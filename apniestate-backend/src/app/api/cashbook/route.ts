import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { getCashbook, createCashbookEntry } from "@/modules/cashbook/cashbook.service";
import { syncProjectFinancialSnapshots } from "@/modules/budgets/budgets.service";
import {
  assertProjectAccess,
  isOrgFinanceRole,
  resolveSingleDayWindow,
  resolveUserCompanyId,
} from "@/modules/finance/expense-auth";
import { ok, created, forbidden } from "@/lib/response";

export const GET = withAuth(async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const dateParam = url.searchParams.get("date") || undefined;
  const startDate = url.searchParams.get("start_date") || undefined;
  const endDate = url.searchParams.get("end_date") || undefined;
  const siteId = url.searchParams.get("site_id") || undefined;
  const projectId = url.searchParams.get("project_id") || undefined;

  if (projectId) {
    const access = await assertProjectAccess(user, projectId);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
  } else if (!isOrgFinanceRole(user.role)) {
    return forbidden("Project selection is required for your role.");
  }

  // Non-org roles (e.g. Site Supervisor, PM) only get single-day cashbook entries, never full project history or overall balances
  if (!isOrgFinanceRole(user.role)) {
    const { dayStr, dayStart, nextDayStart } = resolveSingleDayWindow(dateParam || startDate);
    const data = await getCashbook(
      dayStart.toISOString(),
      new Date(nextDayStart.getTime() - 1).toISOString(),
      siteId,
      projectId
    );
    return ok({
      openingBalance: 0,
      cashReceived: data.cashReceived,
      cashSpent: data.cashSpent,
      currentBalance: data.cashReceived - data.cashSpent,
      entries: data.entries,
      dailyOnly: true,
      selectedDate: dayStr,
    });
  }

  const data = await getCashbook(startDate, endDate, siteId, projectId);
  return ok(data);
});

export const POST = withAuth(async (req: NextRequest, user) => {
  const body = await req.json();
  const projectId = body.project_id || body.projectId || undefined;

  if (projectId) {
    const access = await assertProjectAccess(user, projectId);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
  } else if (!isOrgFinanceRole(user.role)) {
    return forbidden("Project ID is required when recording a cashbook entry.");
  } else {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace required.");
  }

  const entry = await createCashbookEntry(body, user.sub);
  await syncProjectFinancialSnapshots(entry.project_id || projectId);
  return created(entry, "Cashbook entry created");
});
