import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, badRequest, notFound, forbidden, serverError } from "@/lib/response";
import { getCrmUserContext } from "@/modules/crm/crm-permissions";
import { canTelecallerAccessLead, crmAnalyticsCache, getTelecallerPermittedFolderIds } from "@/modules/crm/folder-access";

// GET /api/crm/leads/[id]
export const GET = withCrmAuth(async (req, user, context) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    const { id } = await context.params;
    const lead = await prisma.crmLead.findFirst({
      where: { id, company_id: user.company_id },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        creator: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, name: true } },
        folder: { select: { id: true, name: true, color: true } },
        followups: { orderBy: { created_at: "desc" }, take: 20 },
        activities: { orderBy: { created_at: "desc" }, take: 20 },
        deals: { orderBy: { deal_date: "desc" } },
      },
    });

    if (!lead) return notFound("Lead");

    // Security check: Telecaller only accesses permitted folders / own leads
    if (crmCtx.leadScope === "OWN") {
      const permittedFolderIds = await getTelecallerPermittedFolderIds(user.sub, user.company_id);
      if (!canTelecallerAccessLead(user.sub, permittedFolderIds, lead)) {
        return forbidden("You do not have access to view this lead.");
      }
    }

    return ok(lead);
  } catch (err: any) {
    console.error("CRM Lead GET error:", err);
    return serverError(err.message);
  }
});

// PUT /api/crm/leads/[id]
export const PUT = withCrmAuth(async (req, user, context) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    const { id } = await context.params;
    const existing = await prisma.crmLead.findFirst({
      where: { id, company_id: user.company_id },
    });

    if (!existing) return notFound("Lead");

    // Security check: Telecaller can only edit accessible leads & permitted folders
    let permittedFolderIds: string[] = [];
    if (crmCtx.leadScope === "OWN") {
      permittedFolderIds = await getTelecallerPermittedFolderIds(user.sub, user.company_id);
      if (!canTelecallerAccessLead(user.sub, permittedFolderIds, existing)) {
        return forbidden("You do not have permission to edit this lead.");
      }
    }

    const body = await req.json();

    // Re-derive initials if name changed
    let initials = existing.initials;
    if (body.name && body.name !== existing.name) {
      initials = body.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase();
    }

    // Telecaller cannot reassign leads
    let assigned_to = existing.assigned_to;
    if (crmCtx.leadScope !== "OWN" && body.assigned_to !== undefined) {
      assigned_to = body.assigned_to || null;
    }

    // Validate folder_id if changing
    let folder_id = existing.folder_id;
    if (body.folder_id !== undefined) {
      if (body.folder_id) {
        const folder = await prisma.crmLeadFolder.findFirst({
          where: { id: String(body.folder_id), company_id: user.company_id },
          select: { id: true },
        });
        if (!folder) return badRequest("Invalid lead folder");
        if (
          crmCtx.leadScope === "OWN" &&
          folder.id !== existing.folder_id &&
          !permittedFolderIds.includes(folder.id)
        ) {
          return forbidden("You do not have permission to move leads into this folder.");
        }
        folder_id = folder.id;
      } else {
        folder_id = null;
      }
    }

    const lead = await prisma.crmLead.update({
      where: { id },
      data: {
        name: body.name ?? existing.name,
        initials,
        phone: body.phone !== undefined ? body.phone : existing.phone,
        email: body.email !== undefined ? body.email : existing.email,
        type: body.type ?? existing.type,
        status: body.status ?? existing.status,
        priority: body.priority ?? existing.priority,
        source: body.source !== undefined ? body.source : existing.source,
        budget: body.budget !== undefined ? body.budget : existing.budget,
        city: body.city !== undefined ? body.city : existing.city,
        tags: body.tags ?? existing.tags,
        assigned_to,
        notes: body.notes !== undefined ? body.notes : existing.notes,
        project_id: body.project_id !== undefined ? body.project_id : existing.project_id,
        folder_id,
        last_contacted_at: body.last_contacted_at ? new Date(body.last_contacted_at) : existing.last_contacted_at,
      },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        creator: { select: { id: true, name: true, email: true } },
        project: { select: { id: true, name: true } },
        folder: { select: { id: true, name: true, color: true } },
      },
    });

    // Auto-create activity on lead update or status change
    if (body.activity_title) {
      await prisma.crmActivity.create({
        data: {
          company_id: user.company_id,
          lead_id: id,
          created_by: user.sub,
          type: (body.activity_type as any) || "NOTE",
          title: body.activity_title,
          description: body.activity_description || null,
        },
      });
    } else if (body.status && body.status !== existing.status) {
      await prisma.crmActivity.create({
        data: {
          company_id: user.company_id,
          lead_id: id,
          created_by: user.sub,
          type: "NOTE",
          title: `Status changed from ${existing.status} to ${body.status}`,
        },
      });
    }

    crmAnalyticsCache.deletePrefix(`${user.company_id}_`);

    if (lead.assigned_to && lead.assigned_to !== existing.assigned_to) {
      await prisma.notification.create({
        data: {
          user_id: lead.assigned_to,
          company_id: user.company_id,
          title: `Lead Assigned: ${lead.name}`,
          message: `Lead ${lead.name} (${lead.phone || 'No phone'}) has been assigned to you.`,
          type: "info",
          link: "/crm?tab=leads",
          entity_type: "CrmLead",
          entity_id: lead.id,
          priority: "NORMAL",
        },
      }).catch(err => console.warn("Failed to create lead reassignment notification:", err));
    }

    return ok(lead, "Lead updated");
  } catch (err: any) {
    console.error("CRM Lead PUT error:", err);
    return serverError(err.message);
  }
});

// DELETE /api/crm/leads/[id]
export const DELETE = withCrmAuth(async (req, user, context) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    // Telecaller cannot delete leads
    if (!crmCtx.hasCapability("CRM_DELETE_LEAD")) {
      return forbidden("You do not have permission to delete leads.");
    }

    const { id } = await context.params;
    const existing = await prisma.crmLead.findFirst({
      where: { id, company_id: user.company_id },
    });

    if (!existing) return notFound("Lead");

    await prisma.crmLead.delete({ where: { id } });
    return ok(null, "Lead deleted");
  } catch (err: any) {
    console.error("CRM Lead DELETE error:", err);
    return serverError(err.message);
  }
});
