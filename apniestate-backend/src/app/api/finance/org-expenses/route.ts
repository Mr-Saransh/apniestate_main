import { NextRequest } from "next/server";
import { withPermission } from "@/middleware/auth.middleware";
import { ok } from "@/lib/response";
import { getOrgExpenseSummaryForBuilder } from "@/modules/finance/expense-auth";

export const GET = withPermission("finance.read", async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const period = url.searchParams.get("period") as "daily" | "weekly" | "monthly" | "custom" | null;
  const from = url.searchParams.get("from") || undefined;
  const to = url.searchParams.get("to") || undefined;
  const projectId = url.searchParams.get("project_id") || undefined;
  const category = url.searchParams.get("category") || undefined;
  const status = url.searchParams.get("status") || undefined;

  const result = await getOrgExpenseSummaryForBuilder(user, {
    period: period || undefined,
    from,
    to,
    projectId,
    category,
    status,
  });

  if (!result.ok) {
    return Response.json({ success: false, message: result.error }, { status: result.status });
  }

  return ok(result.data);
});
