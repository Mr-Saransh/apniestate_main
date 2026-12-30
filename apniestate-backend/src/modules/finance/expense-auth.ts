import { prisma } from "@/lib/prisma";
import type { JWTPayload } from "@/types";

export async function resolveUserCompanyId(user: JWTPayload): Promise<string | null> {
  if (user.company_id) return user.company_id;
  const dbUser = await prisma.user.findUnique({
    where: { id: user.sub },
    select: { company_id: true },
  });
  return dbUser?.company_id || null;
}

export function isCompanyOwnerRole(role?: string | null): boolean {
  return role === "BUILDER" || role === "ADMIN";
}

export function isOrgFinanceRole(role?: string | null): boolean {
  return role === "BUILDER" || role === "ADMIN" || role === "ACCOUNTANT";
}

export function isDailyFinanceRole(role?: string | null): boolean {
  return (
    isOrgFinanceRole(role) ||
    role === "PROJECT_MANAGER" ||
    role === "SITE_SUPERVISOR"
  );
}

/**
 * Resolves a single IST calendar date window [dayStart, nextDayStart) for daily-scoped views.
 */
export function resolveSingleDayWindow(rawDate?: string | null): {
  dayStr: string;
  dayStart: Date;
  nextDayStart: Date;
} {
  if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
    const dayStr = rawDate.trim();
    const dayStart = new Date(dayStr);
    if (!isNaN(dayStart.getTime())) {
      return {
        dayStr,
        dayStart,
        nextDayStart: new Date(dayStart.getTime() + 86_400_000),
      };
    }
  }
  const istShifted = new Date(Date.now() + 330 * 60_000);
  const dayStr = istShifted.toISOString().slice(0, 10);
  const dayStart = new Date(dayStr);
  return {
    dayStr,
    dayStart,
    nextDayStart: new Date(dayStart.getTime() + 86_400_000),
  };
}

/**
 * Returns the IDs of all projects the user is authorized to access within their organization.
 */
export async function getAuthorizedProjectIdsForUser(user: JWTPayload): Promise<string[]> {
  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return [];

  if (isOrgFinanceRole(user.role)) {
    const projects = await prisma.project.findMany({
      where: { company_id: companyId },
      select: { id: true },
    });
    return projects.map((p) => p.id);
  }

  const projects = await prisma.project.findMany({
    where: {
      company_id: companyId,
      OR: [
        { builder_id: user.sub },
        { manager_id: user.sub },
        { sites: { some: { OR: [{ supervisor_id: user.sub }, { site_assignments: { some: { user_id: user.sub } } }] } } },
        { project_assignments: { some: { user_id: user.sub } } },
        { subcontractor_assignments: { some: { user_id: user.sub } } },
      ],
    },
    select: { id: true },
  });

  return projects.map((p) => p.id);
}

/**
 * Verifies organization isolation and project-level assignment before exposing or modifying project financial data.
 */
export async function assertProjectAccess(
  user: JWTPayload,
  projectId: string
): Promise<
  | { ok: true; companyId: string; project: { id: string; name: string; company_id: string | null; builder_id: string; manager_id: string | null } }
  | { ok: false; status: number; error: string }
> {
  const companyId = await resolveUserCompanyId(user);
  if (!companyId) {
    return { ok: false, status: 403, error: "Forbidden: organization workspace is required." };
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      company_id: true,
      builder_id: true,
      manager_id: true,
    },
  });

  if (!project) {
    return { ok: false, status: 404, error: "Project not found." };
  }

  if (project.company_id && project.company_id !== companyId) {
    return { ok: false, status: 403, error: "Forbidden: cross-organization project access denied." };
  }
  if (!project.company_id && project.builder_id !== user.sub) {
    return { ok: false, status: 403, error: "Forbidden: project does not belong to your organization." };
  }

  if (isOrgFinanceRole(user.role)) {
    return { ok: true, companyId, project };
  }

  if (project.builder_id === user.sub || project.manager_id === user.sub) {
    return { ok: true, companyId, project };
  }

  const [assignment, siteSupervisor] = await Promise.all([
    prisma.projectAssignment.findFirst({
      where: { project_id: projectId, user_id: user.sub },
      select: { id: true },
    }),
    prisma.site.findFirst({
      where: { project_id: projectId, OR: [{ supervisor_id: user.sub }, { site_assignments: { some: { user_id: user.sub, company_id: companyId } } }] },
      select: { id: true },
    }),
  ]);

  if (!assignment && !siteSupervisor) {
    return { ok: false, status: 403, error: "Forbidden: you are not assigned to this project." };
  }

  return { ok: true, companyId, project };
}

/**
 * Verifies org & project ownership plus accounting approval locks before editing/deleting an expense record.
 */
export async function assertExpenseMutationAccess(
  user: JWTPayload,
  expenseId: string,
  incomingUpdate?: Record<string, any>
): Promise<
  | { ok: true; companyId: string; expense: any; canApprove: boolean }
  | { ok: false; status: number; error: string }
> {
  const companyId = await resolveUserCompanyId(user);
  if (!companyId) {
    return { ok: false, status: 403, error: "Forbidden: organization workspace is required." };
  }

  const expense = await prisma.expense.findUnique({
    where: { id: expenseId },
    include: {
      project: { select: { id: true, name: true, company_id: true, builder_id: true, manager_id: true } },
    },
  });

  if (!expense) {
    return { ok: false, status: 404, error: "Expense record not found." };
  }

  const recordCompanyId = expense.company_id || expense.project?.company_id || null;
  if (recordCompanyId && recordCompanyId !== companyId) {
    return { ok: false, status: 403, error: "Forbidden: cross-organization expense modification denied." };
  }
  if (!recordCompanyId && expense.user_id !== user.sub) {
    return { ok: false, status: 403, error: "Forbidden: expense ownership check failed." };
  }

  const canApprove = isCompanyOwnerRole(user.role);
  const canOrgEdit = isOrgFinanceRole(user.role);

  if (canOrgEdit) {
    if (incomingUpdate?.project_id && incomingUpdate.project_id !== expense.project_id) {
      const targetProj = await assertProjectAccess(user, incomingUpdate.project_id);
      if (!targetProj.ok) return targetProj;
    }
    if (incomingUpdate?.status && !canApprove && ["APPROVED", "REJECTED", "PAID"].includes(incomingUpdate.status)) {
      return { ok: false, status: 403, error: "Forbidden: only Builder/Admin can approve or reject expenses." };
    }
    return { ok: true, companyId, expense, canApprove };
  }

  // Non-org-wide roles (e.g. PROJECT_MANAGER, SITE_SUPERVISOR) require assigned project access
  if (!expense.project_id) {
    return { ok: false, status: 403, error: "Forbidden: organization-level expenses cannot be modified by this role." };
  }

  const projCheck = await assertProjectAccess(user, expense.project_id);
  if (!projCheck.ok) return projCheck;

  if (incomingUpdate?.project_id && incomingUpdate.project_id !== expense.project_id) {
    const newProjCheck = await assertProjectAccess(user, incomingUpdate.project_id);
    if (!newProjCheck.ok) return newProjCheck;
  }

  // SITE_SUPERVISOR can only edit own pending expenses
  if (user.role === "SITE_SUPERVISOR" && expense.user_id !== user.sub) {
    return { ok: false, status: 403, error: "Forbidden: you can only modify expenses you recorded." };
  }

  if (incomingUpdate?.status && incomingUpdate.status !== expense.status) {
    return { ok: false, status: 403, error: "Forbidden: you are not authorized to change expense approval status." };
  }

  // Accounting lock: APPROVED or PAID expenses cannot have financial values changed by non-owners
  if (expense.status === "APPROVED" || expense.status === "PAID") {
    const allowedReceiptOnly =
      incomingUpdate &&
      Object.keys(incomingUpdate).every((k) => k === "receipt_url" || k === "description");
    if (!allowedReceiptOnly) {
      return {
        ok: false,
        status: 403,
        error: "Forbidden: approved/paid expenses are locked by accounting rules and cannot be edited or deleted.",
      };
    }
  }

  return { ok: true, companyId, expense, canApprove: false };
}

export interface OrgExpenseFilter {
  period?: "daily" | "weekly" | "monthly" | "custom";
  from?: string;
  to?: string;
  projectId?: string;
  category?: string;
  status?: string;
}

export async function getOrgExpenseSummaryForBuilder(user: JWTPayload, filter: OrgExpenseFilter) {
  if (!isOrgFinanceRole(user.role)) {
    return { ok: false as const, status: 403, error: "Forbidden: organization-wide expense analytics require Builder, Admin, or Accountant access." };
  }

  const companyId = await resolveUserCompanyId(user);
  if (!companyId) {
    return { ok: false as const, status: 403, error: "Forbidden: organization workspace is required." };
  }

  // Calculate date bounds
  const now = new Date();
  let startDate: Date | undefined;
  let endDate: Date | undefined;

  if (filter.period === "daily") {
    startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));
    endDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59));
  } else if (filter.period === "weekly") {
    endDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59));
    startDate = new Date(endDate.getTime() - 6 * 24 * 60 * 60 * 1000);
    startDate.setUTCHours(0, 0, 0, 0);
  } else if (filter.period === "monthly") {
    startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
    endDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59));
  } else if (filter.from || filter.to) {
    if (filter.from) startDate = new Date(`${filter.from}T00:00:00.000Z`);
    if (filter.to) endDate = new Date(`${filter.to}T23:59:59.999Z`);
  }

  // Strictly scope to company projects + company_id
  const companyProjects = await prisma.project.findMany({
    where: { company_id: companyId },
    select: { id: true, name: true, status: true, budget: true },
  });
  const companyProjectIds = companyProjects.map((p) => p.id);

  if (filter.projectId && !companyProjectIds.includes(filter.projectId)) {
    return { ok: false as const, status: 403, error: "Forbidden: project does not belong to your organization." };
  }

  const where: any = {
    OR: [
      { company_id: companyId },
      ...(companyProjectIds.length > 0 ? [{ project_id: { in: companyProjectIds } }] : []),
    ],
  };

  if (filter.projectId) {
    where.project_id = filter.projectId;
  }
  if (filter.category && filter.category !== "ALL") {
    where.category = filter.category;
  }
  if (filter.status && filter.status !== "ALL") {
    where.status = filter.status;
  }
  if (startDate || endDate) {
    where.date = {};
    if (startDate) where.date.gte = startDate;
    if (endDate) where.date.lte = endDate;
  }

  const expenses = await prisma.expense.findMany({
    where,
    include: {
      project: { select: { id: true, name: true } },
      site: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, role: true } },
    },
    orderBy: [{ date: "desc" }, { created_at: "desc" }],
  });

  let totalAmount = 0;
  let approvedAmount = 0;
  let pendingAmount = 0;

  const projectMap = new Map<string, { project_id: string; project_name: string; total: number; approved: number; pending: number; count: number }>();
  companyProjects.forEach((p) => {
    if (!filter.projectId || filter.projectId === p.id) {
      projectMap.set(p.id, { project_id: p.id, project_name: p.name, total: 0, approved: 0, pending: 0, count: 0 });
    }
  });

  const categoryMap = new Map<string, { category: string; total: number; count: number }>();
  const dailyMap = new Map<string, { date: string; total: number; count: number }>();

  for (const exp of expenses) {
    totalAmount += exp.amount;
    if (exp.status === "APPROVED" || exp.status === "PAID") approvedAmount += exp.amount;
    else if (exp.status === "PENDING") pendingAmount += exp.amount;

    const pid = exp.project_id || "UNASSIGNED";
    const pname = exp.project?.name || "Organization General";
    const pEntry = projectMap.get(pid) || { project_id: pid, project_name: pname, total: 0, approved: 0, pending: 0, count: 0 };
    pEntry.total += exp.amount;
    if (exp.status === "APPROVED" || exp.status === "PAID") pEntry.approved += exp.amount;
    else if (exp.status === "PENDING") pEntry.pending += exp.amount;
    pEntry.count += 1;
    projectMap.set(pid, pEntry);

    const cat = exp.category || "Uncategorized";
    const cEntry = categoryMap.get(cat) || { category: cat, total: 0, count: 0 };
    cEntry.total += exp.amount;
    cEntry.count += 1;
    categoryMap.set(cat, cEntry);

    const dayKey = new Date(exp.date).toISOString().split("T")[0];
    const dEntry = dailyMap.get(dayKey) || { date: dayKey, total: 0, count: 0 };
    dEntry.total += exp.amount;
    dEntry.count += 1;
    dailyMap.set(dayKey, dEntry);
  }

  return {
    ok: true as const,
    data: {
      summary: {
        total_amount: totalAmount,
        approved_amount: approvedAmount,
        pending_amount: pendingAmount,
        expense_count: expenses.length,
        project_count: companyProjects.length,
      },
      project_breakdown: Array.from(projectMap.values()).sort((a, b) => b.total - a.total),
      category_breakdown: Array.from(categoryMap.values())
        .map((c) => ({ ...c, percentage: totalAmount > 0 ? Math.round((c.total / totalAmount) * 1000) / 10 : 0 }))
        .sort((a, b) => b.total - a.total),
      daily_summary: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
      projects: companyProjects,
      records: expenses,
    },
  };
}
