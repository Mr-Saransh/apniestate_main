import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, badRequest, forbidden, serverError } from "@/lib/response";
import { getCrmUserContext } from "@/modules/crm/crm-permissions";
import { invalidateFolderAccessCache } from "@/modules/crm/folder-access";

interface FolderAssignmentItem {
  folder_id: string;
  user_ids: string[];
}

// POST /api/crm/folders/distribute — batch assign/distribute folders & permissions among telecallers
export const POST = withCrmAuth(async (req: NextRequest, user) => {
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
      return forbidden("Only Builders and CRM Managers can distribute folders.");
    }

    const cid = user.company_id;
    const body = await req.json();
    const assignments: FolderAssignmentItem[] = Array.isArray(body.assignments) ? body.assignments : [];
    const assignUnassignedLeads = Boolean(body.assign_unassigned_leads);

    if (assignments.length === 0) {
      return badRequest("Provide at least one folder assignment.");
    }

    const folderIds: string[] = Array.from(
      new Set<string>(assignments.map((a) => String(a.folder_id).trim()).filter(Boolean))
    );
    const allUserIds: string[] = Array.from(
      new Set<string>(
        assignments.flatMap((a) =>
          Array.isArray(a.user_ids) ? a.user_ids.map((id) => String(id).trim()).filter(Boolean) : []
        )
      )
    );

    const [validFolders, activeMembers] = await Promise.all([
      prisma.crmLeadFolder.findMany({
        where: { company_id: cid, id: { in: folderIds } },
        select: { id: true, name: true },
      }),
      allUserIds.length > 0
        ? prisma.companyMembership.findMany({
            where: { company_id: cid, status: "ACTIVE", user_id: { in: allUserIds } },
            select: { user_id: true },
          })
        : Promise.resolve([]),
    ]);

    const validFolderSet = new Set(validFolders.map((f) => f.id));
    const validUserSet = new Set(activeMembers.map((m) => m.user_id));

    const cleanAssignments = assignments
      .filter((a) => validFolderSet.has(a.folder_id))
      .map((a) => ({
        folder_id: a.folder_id,
        user_ids: [...new Set((a.user_ids || []).filter((uid) => validUserSet.has(uid)))],
      }));

    if (cleanAssignments.length === 0) {
      return badRequest("No valid folders specified.");
    }

    let totalPermissionsSet = 0;
    let totalLeadsAssigned = 0;

    await prisma.$transaction(async (tx) => {
      const targetFolderIds = cleanAssignments.map((a) => a.folder_id);
      const existingAccessRows = await tx.crmLeadFolderAccess.findMany({
        where: { company_id: cid, folder_id: { in: targetFolderIds } },
        select: { folder_id: true, user_id: true },
      });

      const nextSetByFolder = new Map<string, Set<string>>();
      cleanAssignments.forEach((a) => nextSetByFolder.set(a.folder_id, new Set(a.user_ids)));

      const revokedByFolder = new Map<string, string[]>();
      for (const row of existingAccessRows) {
        const nextUsers = nextSetByFolder.get(row.folder_id);
        if (nextUsers && !nextUsers.has(row.user_id)) {
          const list = revokedByFolder.get(row.folder_id) || [];
          list.push(row.user_id);
          revokedByFolder.set(row.folder_id, list);
        }
      }

      for (const [fid, revokedUids] of revokedByFolder.entries()) {
        if (revokedUids.length > 0) {
          await tx.crmLead.updateMany({
            where: { company_id: cid, folder_id: fid, assigned_to: { in: revokedUids } },
            data: { assigned_to: null },
          });
        }
      }

      await tx.crmLeadFolderAccess.deleteMany({
        where: {
          company_id: cid,
          folder_id: { in: targetFolderIds },
        },
      });

      const accessRows = cleanAssignments.flatMap((a) =>
        a.user_ids.map((uid) => ({
          folder_id: a.folder_id,
          user_id: uid,
          company_id: cid,
          granted_by: user.sub,
        }))
      );

      if (accessRows.length > 0) {
        await tx.crmLeadFolderAccess.createMany({ data: accessRows });
        totalPermissionsSet = accessRows.length;
      }

      if (assignUnassignedLeads) {
        for (const item of cleanAssignments) {
          if (item.user_ids.length === 0) continue;

          if (item.user_ids.length === 1) {
            const res = await tx.crmLead.updateMany({
              where: { company_id: cid, folder_id: item.folder_id, assigned_to: null },
              data: { assigned_to: item.user_ids[0] },
            });
            totalLeadsAssigned += res.count;
          } else {
            const unassigned = await tx.crmLead.findMany({
              where: { company_id: cid, folder_id: item.folder_id, assigned_to: null },
              select: { id: true },
              orderBy: { created_at: "desc" },
            });
            if (unassigned.length > 0) {
              const buckets = new Map<string, string[]>();
              item.user_ids.forEach((uid) => buckets.set(uid, []));
              unassigned.forEach((l, idx) => {
                const target = item.user_ids[idx % item.user_ids.length];
                buckets.get(target)!.push(l.id);
              });
              for (const [uid, ids] of buckets.entries()) {
                if (ids.length === 0) continue;
                const res = await tx.crmLead.updateMany({
                  where: { id: { in: ids }, company_id: cid },
                  data: { assigned_to: uid },
                });
                totalLeadsAssigned += res.count;
              }
            }
          }
        }
      }
    });

    invalidateFolderAccessCache(cid);

    return ok(
      {
        folders_updated: cleanAssignments.length,
        permissions_count: totalPermissionsSet,
        leads_assigned: totalLeadsAssigned,
      },
      assignUnassignedLeads && totalLeadsAssigned > 0
        ? `Updated access on ${cleanAssignments.length} folder(s) & distributed ${totalLeadsAssigned} leads`
        : `Updated folder access permissions for ${cleanAssignments.length} folder(s)`
    );
  } catch (err: any) {
    console.error("CRM Distribute Folders error:", err);
    return serverError(err.message);
  }
});
