import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { CreateMilestoneSchema } from "@/modules/milestones/milestones.schema";
import { getMilestones, createMilestone } from "@/modules/milestones/milestones.service";
import { assertProjectAccess, getAuthorizedProjectIdsForUser } from "@/modules/finance/expense-auth";
import { ok, created } from "@/lib/response";

export const GET = withAuth(async (req, user) => {
  const url = new URL(req.url);
  const projectId = url.searchParams.get("project_id") || undefined;
  if (projectId) {
    const access = await assertProjectAccess(user, projectId);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
    const milestones = await getMilestones(projectId);
    return ok(milestones);
  }
  const allowedProjectIds = await getAuthorizedProjectIdsForUser(user);
  const milestones = await getMilestones(undefined, allowedProjectIds);
  return ok(milestones);
});

export const POST = withAuth(async (req, user) => {
  const parsed = await validateBody(req, CreateMilestoneSchema);
  if ("error" in parsed) return parsed.error;
  const access = await assertProjectAccess(user, parsed.data.project_id);
  if (!access.ok) {
    return Response.json({ success: false, message: access.error }, { status: access.status });
  }
  const milestone = await createMilestone(parsed.data);
  return created(milestone, "Milestone created");
});
