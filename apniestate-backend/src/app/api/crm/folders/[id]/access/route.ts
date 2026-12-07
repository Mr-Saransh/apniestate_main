import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, badRequest, forbidden, notFound, serverError } from "@/lib/response";
import { getCrmUserContext } from "@/modules/crm/crm-permissions";
import { invalidateFolderAccessCache } from "@/modules/crm/folder-access";

// PUT /api/crm/folders/[id]/access — grant/update telecaller access permissions on a folder
export const PUT = withCrmAuth(async (req: NextRequest, user, context) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    if (
      !crmCtx.hasCapability("CRM_MANAGE_FOLDERS") &&
      crmCtx.crmRole !== "BUILDER" &&
      crmCtx.crmRole !== "CRM_MANAGER"
    ) {
      return forbidden("Only Builders and CRM Managers can manage folder permissions.");
    }

    const { id: folderId } = await context.params;
    const cid = user.company_id;

    const folder = await prisma.crmLeadFolder.findFirst({
      where: { id: folderId, company_id: cid },
      select: { id: true, name: true },
    });
    if (!folder) return notFound("Folder");

    const body = await req.json();
    const rawUserIds: string[] = Array.isArray(body.user_ids)
      ? Array.from(new Set<string>(body.user_ids.map((id: any) => String(id).trim()).filter(Boolean)))
      : [];
    const distributeLeads = Boolean(body.distribute_leads);

    // Filter to active members of this company
    let validUserIds: string[] = [];
    if (rawUserIds.length > 0) {
      const memberships = await prisma.companyMembership.findMany({
        where: {
          company_id: cid,
          status: "ACTIVE",
          user_id: { in: rawUserIds },
        },
        select: { user_id: true, roles: true },
      });
      validUserIds = memberships
        .filter((m) => !m.roles.includes("HR") || m.roles.some((r) => ["TELECALLER", "SALES_EXECUTIVE", "CRM_MANAGER", "BUILDER", "ADMIN"].includes(r)))
        .map((m) => m.user_id);
    }

    let distributedCount = 0;

    await prisma.$transaction(async (tx) => {
      // Find users whose folder permission is being explicitly revoked
      const existingAccess = await tx.crmLeadFolderAccess.findMany({
        where: { folder_id: folderId, company_id: cid },
        select: { user_id: true },
      });
      const validSet = new Set(validUserIds);
      const revokedUserIds = existingAccess.map((a) => a.user_id).filter((uid) => !validSet.has(uid));

      if (revokedUserIds.length > 0) {
        // Return leads assigned to revoked telecallers in this folder back to unassigned pool
        await tx.crmLead.updateMany({
          where: {
            company_id: cid,
            folder_id: folderId,
            assigned_to: { in: revokedUserIds },
          },
          data: { assigned_to: null },
        });
      }

      await tx.crmLeadFolderAccess.deleteMany({
        where: { folder_id: folderId, company_id: cid },
      });

      if (validUserIds.length > 0) {
        await tx.crmLeadFolderAccess.createMany({
          data: validUserIds.map((uid) => ({
            folder_id: folderId,
            user_id: uid,
            company_id: cid,
            granted_by: user.sub,
          })),
        });

        if (distributeLeads) {
          const unassignedLeads = await tx.crmLead.findMany({
            where: { company_id: cid, folder_id: folderId, assigned_to: null },
            select: { id: true },
            orderBy: { created_at: "desc" },
          });

          if (unassignedLeads.length > 0) {
            if (validUserIds.length === 1) {
              const res = await tx.crmLead.updateMany({
                where: { company_id: cid, folder_id: folderId, assigned_to: null },
                data: { assigned_to: validUserIds[0] },
              });
              distributedCount = res.count;
            } else {
              const buckets = new Map<string, string[]>();
              validUserIds.forEach((uid) => buckets.set(uid, []));
              unassignedLeads.forEach((l, idx) => {
                const target = validUserIds[idx % validUserIds.length];
                buckets.get(target)!.push(l.id);
              });
              await Promise.all(
                Array.from(buckets.entries())
                  .filter(([, ids]) => ids.length > 0)
                  .map(([uid, ids]) =>
                    tx.crmLead.updateMany({
                      where: { id: { in: ids }, company_id: cid },
                      data: { assigned_to: uid },
                    })
                  )
              );
              distributedCount = unassignedLeads.length;
            }
          }
        }
      }
    });

    invalidateFolderAccessCache(cid);

    const updatedAccess = await prisma.crmLeadFolderAccess.findMany({
      where: { folder_id: folderId, company_id: cid },
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    return ok(
      {
        folder_id: folderId,
        access_users: updatedAccess.map((a) => a.user),
        distributed_leads_count: distributedCount,
      },
      distributeLeads && distributedCount > 0
        ? `Updated access for "${folder.name}" & distributed ${distributedCount} leads`
        : `Updated access permissions for "${folder.name}"`
    );
  } catch (err: any) {
    console.error("CRM Folder Access PUT error:", err);
    return serverError(err.message);
  }
});
