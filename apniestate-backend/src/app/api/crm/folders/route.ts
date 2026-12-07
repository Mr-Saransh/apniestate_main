import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, created, badRequest, forbidden, conflict, serverError } from "@/lib/response";
import { getCrmUserContext } from "@/modules/crm/crm-permissions";
import { getTelecallerPermittedFolderIds } from "@/modules/crm/folder-access";

// GET /api/crm/folders — list all lead folders for the company with lead counts
export const GET = withCrmAuth(async (req: NextRequest, user) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    const cid = user.company_id;
    const isTelecaller = crmCtx.leadScope === "OWN";

    let permittedFolderIds: string[] = [];
    if (isTelecaller) {
      permittedFolderIds = await getTelecallerPermittedFolderIds(user.sub, cid);
    }

    const folderWhere: any = isTelecaller
      ? {
          company_id: cid,
          OR: [
            ...(permittedFolderIds.length > 0 ? [{ id: { in: permittedFolderIds } }] : []),
            { leads: { some: { OR: [{ assigned_to: user.sub }, { created_by: user.sub }] } } },
          ],
        }
      : { company_id: cid };

    const leadBaseWhere: any = isTelecaller
      ? {
          company_id: cid,
          folder_id: { not: null },
          OR: [
            { assigned_to: user.sub },
            { created_by: user.sub },
            ...(permittedFolderIds.length > 0
              ? [{ folder_id: { in: permittedFolderIds }, assigned_to: null }]
              : []),
          ],
        }
      : { company_id: cid, folder_id: { not: null } };

    const [folders, totalByFolder, unassignedByFolder] = await Promise.all([
      prisma.crmLeadFolder.findMany({
        where: folderWhere,
        orderBy: { created_at: "desc" },
        include: {
          creator: { select: { id: true, name: true } },
          ...(isTelecaller
            ? {}
            : {
                access_list: {
                  include: {
                    user: { select: { id: true, name: true, email: true } },
                  },
                },
              }),
        },
      }),
      prisma.crmLead.groupBy({
        by: ["folder_id"],
        where: leadBaseWhere,
        _count: true,
      }),
      prisma.crmLead.groupBy({
        by: ["folder_id"],
        where: isTelecaller
          ? {
              company_id: cid,
              ...(permittedFolderIds.length > 0 ? { folder_id: { in: permittedFolderIds } } : { folder_id: "__NONE__" }),
              assigned_to: null,
            }
          : { company_id: cid, folder_id: { not: null }, assigned_to: null },
        _count: true,
      }),
    ]);

    const totalMap = new Map<string, number>();
    totalByFolder.forEach((row: any) => {
      if (row.folder_id) totalMap.set(row.folder_id, row._count);
    });

    const unassignedMap = new Map<string, number>();
    unassignedByFolder.forEach((row: any) => {
      if (row.folder_id) unassignedMap.set(row.folder_id, row._count);
    });

    const enriched = folders.map((f: any) => ({
      ...f,
      access_list: undefined,
      access_users: Array.isArray(f.access_list) ? f.access_list.map((a: any) => a.user) : undefined,
      total_leads: totalMap.get(f.id) || 0,
      unassigned_leads: unassignedMap.get(f.id) || 0,
    }));

    return ok(enriched);
  } catch (err: any) {
    console.error("CRM Folders GET error:", err);
    return serverError(err.message);
  }
});

// POST /api/crm/folders — create a new custom lead folder (Admin / Builder / Manager)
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
      return forbidden("Only Builders and CRM Managers can create lead folders.");
    }

    const body = await req.json();
    const name = body.name ? String(body.name).trim() : "";
    if (!name) {
      return badRequest("Folder name is required");
    }
    if (name.length > 80) {
      return badRequest("Folder name must be 80 characters or fewer");
    }

    const existing = await prisma.crmLeadFolder.findFirst({
      where: {
        company_id: user.company_id,
        name: { equals: name, mode: "insensitive" },
      },
    });

    if (existing) {
      return conflict("A folder with this name already exists");
    }

    const folder = await prisma.crmLeadFolder.create({
      data: {
        company_id: user.company_id,
        name,
        color: body.color ? String(body.color).trim() : "#2648E7",
        created_by: user.sub,
      },
      include: {
        creator: { select: { id: true, name: true } },
      },
    });

    return created(
      { ...folder, total_leads: 0, unassigned_leads: 0 },
      "Folder created successfully"
    );
  } catch (err: any) {
    console.error("CRM Folders POST error:", err);
    return serverError(err.message);
  }
});
