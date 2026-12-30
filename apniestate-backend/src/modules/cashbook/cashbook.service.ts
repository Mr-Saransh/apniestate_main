import { prisma } from "@/lib/prisma";
import { getIstDayWindow } from "@/modules/budgets/budgets.service";

export async function getCashbook(startDate?: string, endDate?: string, siteId?: string, projectId?: string) {
  const where: any = {};
  if (projectId) where.project_id = projectId;
  
  if (startDate || endDate) {
    where.date = {};
    if (startDate) where.date.gte = new Date(startDate);
    if (endDate) where.date.lte = new Date(endDate);
  }

  // Not directly linked to site in schema, but we'll return all for now or we could add siteId if it existed
  const entries = await prisma.cashbook.findMany({
    where,
    orderBy: { date: 'desc' },
    include: {
      recorder: { select: { name: true } }
    }
  });

  // Calculate opening, received, spent, and balance
  let cashReceived = 0;
  let cashSpent = 0;

  entries.forEach(entry => {
    if (entry.type === 'CREDIT') cashReceived += entry.amount;
    else if (entry.type === 'DEBIT') cashSpent += entry.amount;
  });

  return {
    openingBalance: 0, // Mocked for now, needs complex historical calculation
    cashReceived,
    cashSpent,
    currentBalance: cashReceived - cashSpent,
    entries: entries.map(e => ({
      ...e,
      recorderName: e.recorder.name
    }))
  };
}

export async function createCashbookEntry(data: any, userId: string) {
  const dbUser = await prisma.user.findUnique({ where: { id: userId }, select: { company_id: true } });
  const { dayStart } = getIstDayWindow();
  const parsedDate = data.date ? new Date(String(data.date).slice(0, 10)) : dayStart;
  const entry = await prisma.cashbook.create({
    data: {
      amount: data.amount,
      type: data.type,
      date: !isNaN(parsedDate.getTime()) ? parsedDate : dayStart,
      category: data.category,
      description: data.description,
      reference: data.reference,
      project_id: data.project_id || data.projectId || null,
      site_id: data.site_id || data.siteId || null,
      vendor_id: data.vendor_id || data.vendorId || null,
      recorded_by: userId,
      company_id: dbUser?.company_id || null
    }
  });

  await prisma.activityLog.create({
    data: {
      user_id: userId,
      entity_type: "Cashbook",
      entity_id: entry.id,
      action: "CREATE",
      metadata: { amount: entry.amount, type: entry.type }
    }
  });

  return entry;
}
