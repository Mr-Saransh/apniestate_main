import { prisma } from "@/lib/prisma";

export async function getExpenses(
  _userId: string,
  projectId?: string,
  siteId?: string,
  companyId?: string | null,
  authorizedProjectIds?: string[],
  dayWindow?: { dayStart: Date; nextDayStart: Date }
) {
  const where: any = {};
  if (companyId) where.company_id = companyId;
  if (projectId) {
    where.project_id = projectId;
  } else if (authorizedProjectIds) {
    where.project_id = { in: authorizedProjectIds.length > 0 ? authorizedProjectIds : ["__NONE__"] };
  }
  if (siteId) where.site_id = siteId;
  if (dayWindow) {
    where.date = { gte: dayWindow.dayStart, lt: dayWindow.nextDayStart };
  }

  return prisma.expense.findMany({
    where,
    include: {
      site: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, role: true } },
    },
    orderBy: [{ date: "desc" }, { created_at: "desc" }],
  });
}

export async function getExpenseById(id: string) {
  return prisma.expense.findUnique({
    where: { id },
    include: {
      site: { select: { id: true, name: true } },
      project: { select: { id: true, name: true, company_id: true } },
      user: { select: { id: true, name: true, role: true } },
    },
  });
}

export async function createExpense(data: any, userId: string, companyId?: string | null, defaultStatus: "PENDING" | "APPROVED" = "PENDING") {
  const expenseDate = data.date ? new Date(data.date) : new Date();

  let projectId = data.project_id || null;
  let resolvedCompanyId = companyId || null;

  if (!projectId && data.site_id) {
    const site = await prisma.site.findUnique({
      where: { id: data.site_id },
      select: { project_id: true, project: { select: { company_id: true } } },
    });
    projectId = site?.project_id || null;
    resolvedCompanyId = resolvedCompanyId || site?.project?.company_id || null;
  } else if (projectId && !resolvedCompanyId) {
    const proj = await prisma.project.findUnique({
      where: { id: projectId },
      select: { company_id: true },
    });
    resolvedCompanyId = proj?.company_id || null;
  }

  return prisma.expense.create({
    data: {
      amount: parseFloat(data.amount),
      category: data.category,
      description: data.description || null,
      site_id: data.site_id || null,
      project_id: projectId,
      company_id: resolvedCompanyId,
      status: data.status || defaultStatus,
      receipt_url: data.receipt_url || null,
      user_id: userId,
      date: expenseDate,
    },
    include: {
      site: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, role: true } },
    },
  });
}

export async function updateExpense(id: string, data: any) {
  const updateData: any = {};
  if (data.amount !== undefined) updateData.amount = parseFloat(data.amount);
  if (data.category !== undefined) updateData.category = data.category;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.site_id !== undefined) updateData.site_id = data.site_id || null;
  if (data.project_id !== undefined) updateData.project_id = data.project_id || null;
  if (data.receipt_url !== undefined) updateData.receipt_url = data.receipt_url || null;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.date !== undefined && data.date) updateData.date = new Date(data.date);

  return prisma.expense.update({
    where: { id },
    data: updateData,
    include: {
      site: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, role: true } },
    },
  });
}

export async function deleteExpense(id: string) {
  return prisma.expense.delete({ where: { id } });
}
