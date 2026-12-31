import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { UpdateMilestoneSchema } from "@/modules/milestones/milestones.schema";
import { getMilestoneById, updateMilestone, deleteMilestone } from "@/modules/milestones/milestones.service";
import { assertProjectAccess } from "@/modules/finance/expense-auth";
import { ok, notFound, noContent } from "@/lib/response";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth(async (_req: NextRequest, user, ctx?: Ctx) => {
  const { id } = await ctx!.params;
  const milestone = await getMilestoneById(id);
  if (!milestone) return notFound("Milestone");
  const access = await assertProjectAccess(user, milestone.project_id);
  if (!access.ok) {
    return Response.json({ success: false, message: access.error }, { status: access.status });
  }
  return ok(milestone);
});

export const PATCH = withAuth(async (req: NextRequest, user, ctx?: Ctx) => {
  const { id } = await ctx!.params;
  const existing = await getMilestoneById(id);
  if (!existing) return notFound("Milestone");
  const access = await assertProjectAccess(user, existing.project_id);
  if (!access.ok) {
    return Response.json({ success: false, message: access.error }, { status: access.status });
  }
  const parsed = await validateBody(req, UpdateMilestoneSchema);
  if ("error" in parsed) return parsed.error;
  const milestone = await updateMilestone(id, parsed.data);
  return ok(milestone, "Milestone updated");
});

export const DELETE = withAuth(async (_req: NextRequest, user, ctx?: Ctx) => {
  const { id } = await ctx!.params;
  const existing = await getMilestoneById(id);
  if (!existing) return notFound("Milestone");
  const access = await assertProjectAccess(user, existing.project_id);
  if (!access.ok) {
    return Response.json({ success: false, message: access.error }, { status: access.status });
  }
  await deleteMilestone(id);
  return noContent();
});
