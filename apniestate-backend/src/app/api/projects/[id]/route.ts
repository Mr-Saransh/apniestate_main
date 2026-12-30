import { NextRequest } from "next/server";
import { withAuth, withPermission } from "@/middleware/auth.middleware";
import { isWorkspaceAdminRole } from "@/middleware/policy";
import { validateBody } from "@/middleware/validate.middleware";
import { UpdateProjectSchema } from "@/modules/projects/projects.schema";
import { getProjectById, updateProject, deleteProject } from "@/modules/projects/projects.service";
import { canCreateProject, invalidateEntitlementsCache } from "@/modules/subscription/entitlement.service";
import { ok, noContent, notFound, forbidden } from "@/lib/response";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth(async (_req, user, ctx?: Ctx) => {
  const { id } = await ctx!.params;
  const project = await getProjectById(id, user.company_id, user.role);
  if (!project) return notFound("Project");
  return ok(project);
});

export const PATCH = withPermission("projects.update", async (req, user, ctx?: Ctx) => {
  if (!isWorkspaceAdminRole(user.role)) {
    return forbidden("Only Admin or Builder accounts can update projects.");
  }
  const { id } = await ctx!.params;
  const parsed = await validateBody(req, UpdateProjectSchema);
  if ("error" in parsed) return parsed.error;

  // If reactivating a completed/cancelled project, check active project limits
  if (parsed.data.status && ["PLANNING", "ACTIVE", "ON_HOLD"].includes(parsed.data.status)) {
    const existing = await getProjectById(id, user.company_id);
    if (existing && ["COMPLETED", "CANCELLED"].includes(existing.status)) {
      const entitlement = await canCreateProject(user.company_id, user.sub);
      if (!entitlement.allowed) {
        return forbidden(
          entitlement.reason || "Reactivating this project exceeds your current plan limit."
        );
      }
    }
  }

  const project = await updateProject(id, parsed.data, user.company_id);
  if (!project) return notFound("Project");
  if (parsed.data.status) invalidateEntitlementsCache(user.company_id);
  return ok(project, "Project updated");
});

export const DELETE = withPermission("projects.delete", async (_req, user, ctx?: Ctx) => {
  if (!isWorkspaceAdminRole(user.role)) {
    return forbidden("Only Admin or Builder accounts can delete projects.");
  }
  const { id } = await ctx!.params;
  const success = await deleteProject(id, user.company_id);
  if (!success) return notFound("Project");
  invalidateEntitlementsCache(user.company_id);
  return noContent();
});
