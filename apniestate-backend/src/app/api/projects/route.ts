import { NextRequest } from "next/server";
import { withAuth, withPermission } from "@/middleware/auth.middleware";
import { isWorkspaceAdminRole } from "@/middleware/policy";
import { validateBody } from "@/middleware/validate.middleware";
import { CreateProjectSchema } from "@/modules/projects/projects.schema";
import { getProjects, createProject } from "@/modules/projects/projects.service";
import { canCreateProject, invalidateEntitlementsCache } from "@/modules/subscription/entitlement.service";
import { ok, created, forbidden } from "@/lib/response";

export const GET = withAuth(async (_req, user) => {
  const projects = await getProjects(user.sub, user.role, user.company_id);
  return ok(projects);
});

export const POST = withPermission("projects.create", async (req, user) => {
  if (!isWorkspaceAdminRole(user.role)) {
    return forbidden("Only Admin or Builder accounts can create projects.");
  }

  const parsed = await validateBody(req, CreateProjectSchema);
  if ("error" in parsed) return parsed.error;

  // Backend Entitlement Enforcement: Active project limit check
  const entitlement = await canCreateProject(user.company_id, user.sub);
  if (!entitlement.allowed) {
    return forbidden(
      entitlement.reason || "Your current subscription plan limit does not allow creating new projects."
    );
  }

  const project = await createProject(parsed.data, user.sub, user.company_id);
  invalidateEntitlementsCache(project.company_id || user.company_id);
  return created(project, "Project created");
});
