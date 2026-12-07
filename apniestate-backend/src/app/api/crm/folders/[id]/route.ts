import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, badRequest, forbidden, notFound, conflict, serverError } from "@/lib/response";
import { getCrmUserContext } from "@/modules/crm/crm-permissions";
import { invalidateFolderAccessCache } from "@/modules/crm/folder-access";

// PUT /api/crm/folders/[id] — rename or recolor a folder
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
      return forbidden("Only Builders and CRM Managers can update lead folders.");
    }

    const { id } = await context.params;
    const existing = await prisma.crmLeadFolder.findFirst({
      where: { id, company_id: user.company_id },
    });
    if (!existing) return notFound("Folder");

    const body = await req.json();
    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    if (!name) {
      return badRequest("Folder name is required");
    }
    if (name.length > 80) {
      return badRequest("Folder name must be 80 characters or fewer");
    }

    if (name.toLowerCase() !== existing.name.toLowerCase()) {
      const duplicate = await prisma.crmLeadFolder.findFirst({
        where: {
          company_id: user.company_id,
          id: { not: id },
          name: { equals: name, mode: "insensitive" },
        },
      });
      if (duplicate) {
        return conflict("A folder with this name already exists");
      }
    }

    const updated = await prisma.crmLeadFolder.update({
      where: { id },
      data: {
        name,
        color: body.color !== undefined ? String(body.color).trim() : existing.color,
      },
      include: {
        creator: { select: { id: true, name: true } },
      },
    });

    return ok(updated, "Folder updated");
  } catch (err: any) {
    console.error("CRM Folder PUT error:", err);
    return serverError(err.message);
  }
});

// DELETE /api/crm/folders/[id] — delete folder (leads inside remain safe as Unfiled)
export const DELETE = withCrmAuth(async (req: NextRequest, user, context) => {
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
      return forbidden("Only Builders and CRM Managers can delete lead folders.");
    }

    const { id } = await context.params;
    const existing = await prisma.crmLeadFolder.findFirst({
      where: { id, company_id: user.company_id },
    });
    if (!existing) return notFound("Folder");

    await prisma.$transaction(async (tx) => {
      await tx.crmLead.updateMany({
        where: { company_id: user.company_id!, folder_id: id },
        data: { folder_id: null },
      });
      await tx.crmLeadFolder.delete({ where: { id } });
    });

    invalidateFolderAccessCache(user.company_id);

    return ok(null, "Folder deleted");
  } catch (err: any) {
    console.error("CRM Folder DELETE error:", err);
    return serverError(err.message);
  }
});
