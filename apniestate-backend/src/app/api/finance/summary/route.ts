import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";
import { assertProjectAccess } from "@/modules/finance/expense-auth";
import { calculateProjectSpendingSnapshot } from "@/modules/budgets/budgets.service";

export const GET = withAuth(async (req, user) => {
  const url = new URL(req.url);
  const projectId = url.searchParams.get("project_id");

  if (!projectId) {
    return ok({
      total_expenses: 0,
      total_payments: 0,
      pending_payments: 0,
      total_invoiced: 0,
      receivable: 0,
      payable: 0,
      total_budget: 0,
      total_spent: 0,
      budget_variance: 0,
      revenue: 0,
      profit: 0,
      cash_flow: 0,
      expense_count: 0,
      invoice_count: 0,
      payment_count: 0,
    });
  }

  const access = await assertProjectAccess(user, projectId);
  if (!access.ok) {
    return Response.json({ success: false, message: access.error }, { status: access.status });
  }
  const companyId = access.project.company_id || access.companyId;

  // Parallel fetch all independent finance data for this project
  const [
    project,
    budgets,
    expenses,
    cashbook,
    payments,
    invoices,
    spendingSnapshot,
  ] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId },
      select: { budget: true },
    }),
    prisma.budget.findMany({ where: { project_id: projectId } }),
    prisma.expense.findMany({ where: { project_id: projectId } }),
    prisma.cashbook.findMany({ where: { project_id: projectId } }),
    prisma.payment.count({ where: { company_id: companyId } }),
    prisma.invoice.count({ where: { project_id: projectId, company_id: companyId } }),
    calculateProjectSpendingSnapshot(projectId),
  ]);

  // 1. Calculate Budget
  let totalBudget = project?.budget || 0;
  if (totalBudget === 0) {
    totalBudget = budgets.reduce((s, b) => s + b.allocated, 0);
  }

  // 2. Unified Total Spent & Breakdown (zero double-count)
  const totalExpenses = spendingSnapshot.breakdown.directExpenses;
  const totalPurchases = spendingSnapshot.breakdown.materials;
  const totalEquipmentCost = spendingSnapshot.breakdown.equipment;
  const totalLabourCost = spendingSnapshot.breakdown.labour;
  const totalSpent = spendingSnapshot.totalSpent;
  const budgetVariance = totalBudget - totalSpent;

  // 6. Cashbook calculations
  let cashIn = 0;
  let cashOut = 0;
  cashbook.forEach(entry => {
    if (entry.type === 'CREDIT') cashIn += entry.amount;
    else if (entry.type === 'DEBIT') cashOut += entry.amount;
  });
  const cashFlow = cashIn - cashOut;

  return ok({
    total_expenses: totalExpenses,
    total_payments: cashOut,
    pending_payments: 0,
    total_invoiced: 0,
    receivable: 0,
    payable: 0,
    total_budget: totalBudget,
    total_spent: totalSpent,
    budget_variance: budgetVariance,
    revenue: 0,
    profit: 0,
    cash_in: cashIn,
    cash_out: cashOut,
    cash_flow: cashFlow,
    breakdown: {
      materials: totalPurchases,
      labour: totalLabourCost,
      equipment: totalEquipmentCost,
      directExpenses: totalExpenses,
    },
    expense_count: expenses.length,
    invoice_count: invoices,
    payment_count: payments,
  });
});
