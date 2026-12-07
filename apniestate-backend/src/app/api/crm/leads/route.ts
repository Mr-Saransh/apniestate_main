import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, created, badRequest, forbidden, serverError } from "@/lib/response";
import { getCrmUserContext } from "@/modules/crm/crm-permissions";
import { buildTelecallerLeadScope, crmAnalyticsCache, getTelecallerPermittedFolderIds } from "@/modules/crm/folder-access";

// GET /api/crm/leads — list leads scoped to role hierarchy and company
export const GET = withCrmAuth(async (req, user) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const search = url.searchParams.get("search");
    const projectId = url.searchParams.get("project_id");
    const assignedTo = url.searchParams.get("assigned_to");
    const folderId = url.searchParams.get("folder_id");
    const uploadDate = url.searchParams.get("upload_date");
    const tzOffsetParam = url.searchParams.get("tz_offset");

    const andConditions: any[] = [{ company_id: user.company_id }];

    // Role-based lead & folder scoping
    if (crmCtx.leadScope === "OWN") {
      const permittedFolderIds = await getTelecallerPermittedFolderIds(user.sub, user.company_id);
      andConditions.push(buildTelecallerLeadScope(user.sub, permittedFolderIds));
    } else if (assignedTo) {
      if (assignedTo === "unassigned") {
        andConditions.push({ assigned_to: null });
      } else {
        andConditions.push({ assigned_to: assignedTo });
      }
    }

    if (status) andConditions.push({ status });
    if (projectId) andConditions.push({ project_id: projectId });
    if (folderId) {
      if (folderId === "unfiled" || folderId === "none") {
        andConditions.push({ folder_id: null });
      } else {
        andConditions.push({ folder_id: folderId });
      }
    }
    if (uploadDate && /^\d{4}-\d{2}-\d{2}$/.test(uploadDate)) {
      const [y, m, d] = uploadDate.split("-").map(Number);
      const offsetMin = tzOffsetParam !== null && !Number.isNaN(Number(tzOffsetParam)) ? Number(tzOffsetParam) : 0;
      const startUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) + offsetMin * 60 * 1000;
      const endUtcMs = Date.UTC(y, m - 1, d, 23, 59, 59, 999) + offsetMin * 60 * 1000;
      andConditions.push({
        upload_date: {
          gte: new Date(startUtcMs),
          lte: new Date(endUtcMs),
        },
      });
    }
    if (search) {
      andConditions.push({
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { phone: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { city: { contains: search, mode: "insensitive" } },
        ],
      });
    }

    const where: any = andConditions.length === 1 ? andConditions[0] : { AND: andConditions };

    const leads = await prisma.crmLead.findMany({
      where,
      orderBy: { created_at: "desc" },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        creator: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, name: true } },
        folder: { select: { id: true, name: true, color: true } },
        _count: { select: { followups: true, deals: true } },
      },
    });

    return ok(leads);
  } catch (err: any) {
    console.error("CRM Leads GET error:", err);
    return serverError(err.message);
  }
});

// POST /api/crm/leads — create a new lead
export const POST = withCrmAuth(async (req, user) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    const body = await req.json();
    if (!body.name) return badRequest("Lead name is required");

    // Derive initials
    const initials = body.name
      .split(" ")
      .map((n: string) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

    // Random avatar color from palette
    const colors = ["#2648E7", "#10B981", "#3B82F6", "#8B5CF6", "#EC4899", "#F59E0B", "#EF4444"];
    const avatar_color = colors[Math.floor(Math.random() * colors.length)];

    // Enforce assignment rules:
    // Telecallers cannot assign leads to others; assigned_to must be self
    let assigned_to: string | null = user.sub;
    if (crmCtx.leadScope !== "OWN") {
      assigned_to = body.assigned_to ? String(body.assigned_to) : null;
    }

    // Validate folder_id belongs to company if supplied
    let validFolderId: string | null = null;
    if (body.folder_id) {
      const folder = await prisma.crmLeadFolder.findFirst({
        where: { id: String(body.folder_id), company_id: user.company_id },
        select: { id: true },
      });
      if (!folder) return badRequest("Invalid lead folder");
      if (crmCtx.leadScope === "OWN") {
        const permittedFolderIds = await getTelecallerPermittedFolderIds(user.sub, user.company_id);
        if (!permittedFolderIds.includes(folder.id)) {
          const hasAssignedInFolder = await prisma.crmLead.findFirst({
            where: {
              company_id: user.company_id,
              folder_id: folder.id,
              OR: [{ assigned_to: user.sub }, { created_by: user.sub }],
            },
            select: { id: true },
          });
          if (!hasAssignedInFolder) {
            return forbidden("You do not have permission to add leads to this folder.");
          }
        }
      }
      validFolderId = folder.id;
    }

    const uploadDate = body.upload_date ? new Date(body.upload_date) : new Date();

    const lead = await prisma.crmLead.create({
      data: {
        company_id: user.company_id,
        project_id: body.project_id || null,
        folder_id: validFolderId,
        name: body.name,
        initials,
        avatar_color,
        phone: body.phone || null,
        email: body.email || null,
        type: body.type || "BUYER",
        status: body.status || "NEW",
        priority: body.priority || "MEDIUM",
        source: body.source || "Direct",
        budget: body.budget || null,
        city: body.city || null,
        tags: body.tags || [],
        assigned_to,
        created_by: user.sub,
        notes: body.notes || null,
        upload_date: Number.isNaN(uploadDate.getTime()) ? new Date() : uploadDate,
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        creator: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, name: true } },
        folder: { select: { id: true, name: true, color: true } },
      },
    });

    crmAnalyticsCache.deletePrefix(`${user.company_id}_`);

    if (lead.assigned_to) {
      await prisma.notification.create({
        data: {
          user_id: lead.assigned_to,
          company_id: user.company_id,
          title: `New Lead Assigned: ${lead.name}`,
          message: `Lead ${lead.name} (${lead.phone || 'No phone'}) has been assigned to you.`,
          type: "info",
          link: "/crm?tab=leads",
          entity_type: "CrmLead",
          entity_id: lead.id,
          priority: "NORMAL",
        },
      }).catch(err => console.warn("Failed to create lead assignment notification:", err));
    }

    return created(lead, "Lead created successfully");
  } catch (err: any) {
    console.error("CRM Leads POST error:", err);
    return serverError(err.message);
  }
});
