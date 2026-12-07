import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, badRequest, forbidden, serverError } from "@/lib/response";
import { getCrmUserContext } from "@/modules/crm/crm-permissions";
import { buildTelecallerLeadScope, crmAnalyticsCache, getTelecallerPermittedFolderIds } from "@/modules/crm/folder-access";

interface BulkActionBody {
  lead_ids: string[];
  action: "ASSIGN" | "UNASSIGN" | "STATUS_CHANGE" | "MOVE_FOLDER" | "DELETE";
  assigned_to?: string | null;
  status?: string;
  folder_id?: string | null;
}

// POST /api/crm/leads/bulk — Bulk actions on selected leads
export const POST = withCrmAuth(async (req: NextRequest, user) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    const body: BulkActionBody = await req.json();
    if (!body.lead_ids || !Array.isArray(body.lead_ids) || body.lead_ids.length === 0) {
      return badRequest("lead_ids array is required");
    }

    const cid = user.company_id;

    if (body.action === "ASSIGN") {
      if (!crmCtx.hasCapability("CRM_REASSIGN_LEADS") && crmCtx.crmRole !== "BUILDER" && crmCtx.crmRole !== "CRM_MANAGER") {
        return forbidden("Only Builders and CRM Managers can assign leads.");
      }

      if (!body.assigned_to) {
        return badRequest("assigned_to user ID is required for ASSIGN action");
      }

      // Verify recipient belongs to this company (either active membership or same company_id)
      const recipient = await prisma.user.findFirst({
        where: {
          id: body.assigned_to,
          OR: [
            { company_id: cid },
            { memberships: { some: { company_id: cid, status: "ACTIVE" } } },
          ],
        },
        select: { id: true, name: true },
      });
      if (!recipient) return badRequest("Recipient user not found in this company");

      const res = await prisma.crmLead.updateMany({
        where: { id: { in: body.lead_ids }, company_id: cid },
        data: { assigned_to: recipient.id },
      });

      crmAnalyticsCache.deletePrefix(`${cid}_`);

      if (res.count > 0) {
        await prisma.notification.create({
          data: {
            user_id: recipient.id,
            company_id: cid,
            title: `${res.count} Lead${res.count === 1 ? "" : "s"} Assigned`,
            message: `${res.count} lead${res.count === 1 ? " has" : "s have"} been assigned to you.`,
            type: "info",
            link: "/crm?tab=leads",
            entity_type: "CrmLead",
            priority: "NORMAL",
          },
        }).catch(() => {});
      }

      return ok({
        success: true,
        count: res.count,
        message: `Assigned ${res.count} lead${res.count === 1 ? "" : "s"} to ${recipient.name}`,
      });
    }

    if (body.action === "UNASSIGN") {
      if (!crmCtx.hasCapability("CRM_REASSIGN_LEADS") && crmCtx.crmRole !== "BUILDER" && crmCtx.crmRole !== "CRM_MANAGER") {
        return forbidden("Only Builders and CRM Managers can unassign leads.");
      }

      const res = await prisma.crmLead.updateMany({
        where: { id: { in: body.lead_ids }, company_id: cid },
        data: { assigned_to: null },
      });

      return ok({
        success: true,
        count: res.count,
        message: `Moved ${res.count} lead${res.count === 1 ? "" : "s"} to Unassigned`,
      });
    }

    if (body.action === "MOVE_FOLDER") {
      if (!crmCtx.hasCapability("CRM_MANAGE_FOLDERS") && crmCtx.crmRole !== "BUILDER" && crmCtx.crmRole !== "CRM_MANAGER") {
        return forbidden("Only Builders and CRM Managers can organize leads into folders.");
      }

      let validFolderId: string | null = null;
      let folderLabel = "Unfiled";
      if (body.folder_id) {
        const folder = await prisma.crmLeadFolder.findFirst({
          where: { id: body.folder_id, company_id: cid },
          select: { id: true, name: true },
        });
        if (!folder) return badRequest("Target folder not found");
        validFolderId = folder.id;
        folderLabel = folder.name;
      }

      const res = await prisma.crmLead.updateMany({
        where: { id: { in: body.lead_ids }, company_id: cid },
        data: { folder_id: validFolderId },
      });

      return ok({
        success: true,
        count: res.count,
        message: `Moved ${res.count} lead${res.count === 1 ? "" : "s"} to ${folderLabel}`,
      });
    }

    if (body.action === "STATUS_CHANGE") {
      if (!body.status) return badRequest("status is required for STATUS_CHANGE action");

      let whereClause: any = { id: { in: body.lead_ids }, company_id: cid };
      if (crmCtx.leadScope === "OWN") {
        const permittedFolderIds = await getTelecallerPermittedFolderIds(user.sub, cid);
        whereClause = {
          AND: [
            { id: { in: body.lead_ids }, company_id: cid },
            buildTelecallerLeadScope(user.sub, permittedFolderIds),
          ],
        };
      }

      const res = await prisma.crmLead.updateMany({
        where: whereClause,
        data: { status: body.status as any },
      });

      return ok({
        success: true,
        count: res.count,
        message: `Updated status for ${res.count} leads to ${body.status}`,
      });
    }

    if (body.action === "DELETE") {
      if (!crmCtx.hasCapability("CRM_DELETE_LEAD")) {
        return forbidden("You do not have permission to bulk delete leads.");
      }

      const res = await prisma.crmLead.deleteMany({
        where: { id: { in: body.lead_ids }, company_id: cid },
      });

      return ok({
        success: true,
        count: res.count,
        message: `Deleted ${res.count} lead${res.count === 1 ? "" : "s"}`,
      });
    }

    return badRequest("Invalid action specified");
  } catch (err: any) {
    console.error("Bulk lead action error:", err);
    return serverError(err.message);
  }
});
