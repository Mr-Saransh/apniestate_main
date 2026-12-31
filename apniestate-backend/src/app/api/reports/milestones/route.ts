import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, forbidden } from "@/lib/response";
import { assertProjectAccess } from "@/modules/finance/expense-auth";

export const GET = withAuth(async (req, user) => {
  if (user.role === "SITE_SUPERVISOR") {
    return forbidden("Milestone progress reports are not available for Site Supervisor / Engineer.");
  }
  const url = new URL(req.url);
  const projectId = url.searchParams.get("project_id");
  if (!projectId) return Response.json({ message: "project_id required" }, { status: 400 });

  const access = await assertProjectAccess(user, projectId);
  if (!access.ok) {
    return Response.json({ success: false, message: access.error }, { status: access.status });
  }

  const milestones = await prisma.milestone.findMany({
    where: { project_id: projectId },
    orderBy: { target_date: 'asc' }
  });

  const dprs = await prisma.dailyReport.findMany({
    where: { project_id: projectId, status: "APPROVED" },
    orderBy: { report_date: 'asc' },
    select: {
      report_date: true,
      completion_percentage: true,
      summary: true
    }
  });

  const progressOverTime = dprs
    .filter(d => d.completion_percentage != null)
    .map(d => ({
      date: d.report_date.toISOString().split('T')[0],
      completion: d.completion_percentage,
      summary: d.summary
    }));

  return ok({
    milestones,
    progress: progressOverTime
  });
});
