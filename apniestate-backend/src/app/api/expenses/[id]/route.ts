import { NextRequest } from "next/server";
import { withPermission } from "@/middleware/auth.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { UpdateFinanceSchema } from "@/modules/finance/finance.schema";
import { updateExpense, deleteExpense } from "@/modules/finance/finance.service";
import { assertExpenseMutationAccess } from "@/modules/finance/expense-auth";
import { syncProjectFinancialSnapshots } from "@/modules/budgets/budgets.service";
import { ok } from "@/lib/response";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withPermission("finance.update", async (req: NextRequest, user, context?: Ctx) => {
  const { id } = await context!.params;
  const parsed = await validateBody(req, UpdateFinanceSchema);
  if ("error" in parsed) return parsed.error;

  const access = await assertExpenseMutationAccess(user, id, parsed.data as Record<string, any>);
  if (!access.ok) {
    return Response.json({ success: false, message: access.error }, { status: access.status });
  }

  const safeData = { ...parsed.data } as Record<string, any>;
  if (!access.canApprove) {
    delete safeData.status;
  }

  const item = await updateExpense(id, safeData);
  await syncProjectFinancialSnapshots(item.project_id || access.expense.project_id);
  return ok(item, "Expense updated successfully");
});

export const DELETE = withPermission("finance.update", async (_req: NextRequest, user, context?: Ctx) => {
  const { id } = await context!.params;
  const access = await assertExpenseMutationAccess(user, id);
  if (!access.ok) {
    return Response.json({ success: false, message: access.error }, { status: access.status });
  }

  if (!access.canApprove && (access.expense.status === "APPROVED" || access.expense.status === "PAID")) {
    return Response.json(
      { success: false, message: "Forbidden: approved/paid expenses cannot be deleted." },
      { status: 403 }
    );
  }

  await deleteExpense(id);
  await syncProjectFinancialSnapshots(access.expense.project_id);
  return ok(null, "Expense deleted successfully");
});
