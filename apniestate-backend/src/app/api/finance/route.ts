import { NextRequest } from "next/server";
import { withPermission } from "@/middleware/auth.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { CreateFinanceSchema } from "@/modules/finance/finance.schema";
import { getExpenses, createExpense } from "@/modules/finance/finance.service";
import {
  assertProjectAccess,
  getAuthorizedProjectIdsForUser,
  isCompanyOwnerRole,
  isOrgFinanceRole,
  resolveSingleDayWindow,
  resolveUserCompanyId,
} from "@/modules/finance/expense-auth";
import { syncProjectFinancialSnapshots } from "@/modules/budgets/budgets.service";
import { ok, created, badRequest, forbidden } from "@/lib/response";

export const GET = withPermission("finance.read", async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const projectId = url.searchParams.get("project_id") || undefined;
  const siteId = url.searchParams.get("site_id") || undefined;
  const dateParam = url.searchParams.get("date");

  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return forbidden("Organization workspace is required.");

  // Site Supervisor only views daily records (single IST day), never overall project ledger
  const dayWindow =
    user.role === "SITE_SUPERVISOR" || (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam))
      ? resolveSingleDayWindow(dateParam)
      : undefined;

  if (projectId) {
    const access = await assertProjectAccess(user, projectId);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
    const items = await getExpenses(user.sub, projectId, siteId, companyId, undefined, dayWindow);
    return ok(items);
  }

  if (!isOrgFinanceRole(user.role)) {
    const allowedProjectIds = await getAuthorizedProjectIdsForUser(user);
    const items = await getExpenses(user.sub, undefined, siteId, companyId, allowedProjectIds, dayWindow);
    return ok(items);
  }

  const items = await getExpenses(user.sub, undefined, siteId, companyId, undefined, dayWindow);
  return ok(items);
});

export const POST = withPermission("finance.create", async (req: NextRequest, user) => {
  const parsed = await validateBody(req, CreateFinanceSchema);
  if ("error" in parsed) return parsed.error;

  const payload = { ...parsed.data } as Record<string, any>;
  if (!payload.project_id && !isOrgFinanceRole(user.role)) {
    return badRequest("project_id is required.");
  }

  let companyId = await resolveUserCompanyId(user);
  if (payload.project_id) {
    const access = await assertProjectAccess(user, payload.project_id);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
    companyId = access.project.company_id || access.companyId;
  } else if (!isOrgFinanceRole(user.role)) {
    return forbidden("Only Builder/Admin/Accountant can log non-project expenses.");
  }

  if (!isCompanyOwnerRole(user.role)) {
    delete payload.status;
  }

  const item = await createExpense(
    payload,
    user.sub,
    companyId,
    isCompanyOwnerRole(user.role) ? "APPROVED" : "PENDING"
  );
  await syncProjectFinancialSnapshots(item.project_id || payload.project_id);
  return created(item, "Expense created");
});
