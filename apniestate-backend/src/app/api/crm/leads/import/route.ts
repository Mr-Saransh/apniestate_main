import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, badRequest, forbidden, serverError } from "@/lib/response";
import { getCrmUserContext } from "@/modules/crm/crm-permissions";
import { crmAnalyticsCache, getTelecallerPermittedFolderIds } from "@/modules/crm/folder-access";

// POST /api/crm/leads/import — High performance bulk import with batch queries
export const POST = withCrmAuth(async (req: NextRequest, user) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    const body = await req.json();
    const { leads, folder_id, assigned_to, upload_date } = body;

    if (!Array.isArray(leads) || leads.length === 0) {
      return badRequest("Provide a non-empty array of leads");
    }

    // Validate folder if specified
    let validFolderId: string | null = null;
    if (folder_id) {
      const folder = await prisma.crmLeadFolder.findFirst({
        where: { id: String(folder_id), company_id: user.company_id },
        select: { id: true },
      });
      if (!folder) return badRequest("Selected lead folder not found");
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
            return forbidden("You do not have permission to import leads into this folder.");
          }
        }
      }
      validFolderId = folder.id;
    }

    // Determine default assignee for newly imported leads
    // Telecallers own their imported leads; Builders/Managers import into Unassigned pool unless specified
    let resolvedAssignee: string | null = null;
    if (crmCtx.leadScope === "OWN") {
      resolvedAssignee = user.sub;
    } else if (assigned_to) {
      const targetUser = await prisma.user.findFirst({
        where: { id: String(assigned_to) },
        select: { id: true },
      });
      if (targetUser) resolvedAssignee = targetUser.id;
    }

    const importDate = upload_date ? new Date(upload_date) : new Date();
    const effectiveUploadDate = Number.isNaN(importDate.getTime()) ? new Date() : importDate;

    const colors = ["#2648E7", "#10B981", "#3B82F6", "#8B5CF6", "#EC4899", "#F59E0B", "#EF4444"];
    const validStatuses = new Set(["NEW", "CONTACTED", "QUALIFIED", "SITE_VISIT", "NEGOTIATION", "BOOKED", "LOST"]);
    const validPriorities = new Set(["LOW", "MEDIUM", "HIGH"]);
    const validTypes = new Set(["BUYER", "SELLER", "INVESTOR", "RENTER"]);

    // 1. Sanitize and prepare all lead records in memory
    const preparedLeads: any[] = [];
    const phoneList: string[] = [];
    let skipped = 0;

    for (const item of leads) {
      const name = item.name ? String(item.name).trim() : "";
      if (!name) {
        skipped++;
        continue;
      }

      const phone = item.phone ? String(item.phone).replace(/[^\d+]/g, "").trim() : null;
      if (phone) phoneList.push(phone);

      const email = item.email ? String(item.email).trim().toLowerCase() : null;
      const budget = item.budget ? String(item.budget).trim() : null;
      const city = item.city ? String(item.city).trim() : null;
      const source = item.source ? String(item.source).trim() : "Import";

      // Status
      let status = "NEW";
      if (item.status && validStatuses.has(String(item.status).toUpperCase().trim())) {
        status = String(item.status).toUpperCase().trim();
      }

      // Priority
      let priority = "MEDIUM";
      if (item.priority && validPriorities.has(String(item.priority).toUpperCase().trim())) {
        priority = String(item.priority).toUpperCase().trim();
      }

      // Type
      let type = "BUYER";
      if (item.type && validTypes.has(String(item.type).toUpperCase().trim())) {
        type = String(item.type).toUpperCase().trim();
      }

      // Tags
      let tags: string[] = [];
      if (Array.isArray(item.tags)) {
        tags = item.tags.map((t: any) => String(t).trim()).filter(Boolean);
      } else if (typeof item.tags === "string" && item.tags.trim()) {
        tags = item.tags.split(/[,;|]/).map((t: string) => t.trim()).filter(Boolean);
      }

      // Notes & Extra Attributes
      let notes = item.notes ? String(item.notes).trim() : "";
      if (item.extra_attributes && typeof item.extra_attributes === "object") {
        const extraLines = Object.entries(item.extra_attributes)
          .filter(([_, v]) => v !== undefined && v !== null && String(v).trim() !== "")
          .map(([k, v]) => `${k}: ${v}`);
        if (extraLines.length > 0) {
          notes = notes ? `${notes}\n\n[Imported Details]\n${extraLines.join("\n")}` : `[Imported Details]\n${extraLines.join("\n")}`;
        }
      }

      const initials = name
        .split(" ")
        .map((n: string) => n[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
      const avatar_color = colors[Math.floor(Math.random() * colors.length)];

      preparedLeads.push({
        company_id: user.company_id,
        folder_id: validFolderId,
        name,
        initials,
        avatar_color,
        phone,
        email,
        budget,
        city,
        source,
        status,
        type,
        priority,
        tags,
        notes: notes || null,
        assigned_to: resolvedAssignee,
        created_by: user.sub,
        upload_date: effectiveUploadDate,
      });
    }

    if (preparedLeads.length === 0) {
      return ok({ created: 0, updated: 0, skipped, total: leads.length });
    }

    // 2. Batch query to find existing leads with matching phones in a SINGLE query
    const existingMap = new Map<string, any>();
    if (phoneList.length > 0) {
      const existing = await prisma.crmLead.findMany({
        where: {
          company_id: user.company_id,
          phone: { in: phoneList },
        },
        select: { id: true, phone: true, notes: true, tags: true, email: true, budget: true, city: true, folder_id: true },
      });
      for (const ex of existing) {
        if (ex.phone) existingMap.set(ex.phone, ex);
      }
    }

    // 3. Partition into updates and creates
    const toCreate: any[] = [];
    const updatePromises: Promise<any>[] = [];

    for (const lead of preparedLeads) {
      if (lead.phone && existingMap.has(lead.phone)) {
        const ex = existingMap.get(lead.phone)!;
        const mergedTags = Array.from(new Set([...(ex.tags || []), ...(lead.tags || [])]));
        const mergedNotes = lead.notes
          ? ex.notes ? `${ex.notes}\n\n${lead.notes}` : lead.notes
          : ex.notes;

        updatePromises.push(
          prisma.crmLead.update({
            where: { id: ex.id },
            data: {
              name: lead.name,
              email: lead.email || ex.email,
              budget: lead.budget || ex.budget,
              city: lead.city || ex.city,
              notes: mergedNotes,
              tags: mergedTags,
              ...(validFolderId ? { folder_id: validFolderId, upload_date: effectiveUploadDate } : {}),
            },
          })
        );
      } else {
        toCreate.push(lead);
      }
    }

    // 4. Execute createMany in ONE query and updates in parallel
    const [createResult] = await Promise.all([
      toCreate.length > 0 ? prisma.crmLead.createMany({ data: toCreate }) : Promise.resolve({ count: 0 }),
      updatePromises.length > 0 ? Promise.all(updatePromises) : Promise.resolve([]),
    ]);

    crmAnalyticsCache.deletePrefix(`${user.company_id}_`);

    return ok({
      created: createResult.count,
      updated: updatePromises.length,
      skipped,
      total: leads.length,
      upload_date: effectiveUploadDate.toISOString(),
    }, "Import completed");
  } catch (err: any) {
    console.error("CRM Import error:", err);
    return serverError(err.message);
  }
});
