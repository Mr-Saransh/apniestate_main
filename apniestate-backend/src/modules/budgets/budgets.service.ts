import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { CreateBudgetSchema, UpdateBudgetSchema } from "./budgets.schema";

export function getIstDayWindow(now = new Date()) {
  // India Standard Time (UTC+05:30). Postgres @db.Date stores YYYY-MM-DDT00:00:00.000Z.
  const istShifted = new Date(now.getTime() + 330 * 60_000);
  const dayStr = istShifted.toISOString().slice(0, 10);
  const dayStart = new Date(dayStr);
  const nextDayStart = new Date(dayStart.getTime() + 86_400_000);
  const utcDayStart = new Date(dayStart.getTime() - 330 * 60_000);
  const nextUtcDayStart = new Date(nextDayStart.getTime() - 330 * 60_000);
  return { dayStr, dayStart, nextDayStart, utcDayStart, nextUtcDayStart };
}

/**
 * Standard mapping of raw expense / transaction categories to unified budget categories
 */
export function normalizeBudgetCategory(rawCat: string): string {
  const cat = (rawCat || "").trim().toUpperCase();
  if (cat === "MATERIAL") return "MATERIALS";
  if (cat === "SUBCONTRACTS") return "SUBCONTRACT";
  if (cat === "GENERAL" || cat === "OFFICE") return "OVERHEAD";
  if (["WORKFORCE", "LABOUR", "LABOR", "WAGES", "SALARY", "MUSTER"].some(k => cat.includes(k))) {
    return "LABOUR";
  }
  if (["MATERIAL", "MATERIALS", "STOCK", "CEMENT", "STEEL", "BRICK", "SAND", "AGGREGATE", "TILES", "PAINT"].some(k => cat.includes(k))) {
    return "MATERIALS";
  }
  if (["EQUIPMENT", "MACHINERY", "MACHINE", "JCB", "CRANE", "MIXER", "FUEL", "DIESEL", "GENERATOR"].some(k => cat.includes(k))) {
    return "EQUIPMENT";
  }
  if (["SUBCONTRACT", "SUBCONTRACTS", "CONTRACTOR", "FABRICATION", "PLUMBING", "ELECTRICAL"].some(k => cat.includes(k))) {
    return "SUBCONTRACT";
  }
  if (["OVERHEAD", "GENERAL", "OFFICE", "PETTY_CASH", "FOOD", "TEA", "TRAVEL", "PERMIT", "LEGAL", "BROKER"].some(k => cat.includes(k))) {
    return "OVERHEAD";
  }
  if (["CONTINGENCY", "EMERGENCY", "BUFFER", "MISC", "MISCELLANEOUS"].some(k => cat.includes(k))) {
    return "CONTINGENCY";
  }
  return "OTHER";
}

function isPoShadowCashbookEntry(
  cb: { vendor_id: string | null; category: string | null; reference: string | null; description: string | null },
  poNumbers: Set<string>,
  poDueTitles: Set<string>
): boolean {
  const desc = cb.description || "";
  const ref = cb.reference || "";
  if (desc.startsWith("Materials: ") && cb.vendor_id) return true;
  if (ref && poNumbers.has(ref)) return true;
  if (desc.startsWith("Due payment: ")) {
    if (desc.startsWith("Due payment: MAT-") || desc.startsWith("Due payment: PO ")) return true;
    for (const title of poDueTitles) {
      if (title && desc.includes(title)) return true;
    }
  }
  return false;
}

export interface ProjectSpendingSnapshot {
  categorySpending: Record<string, number>;
  breakdown: {
    materials: number;
    labour: number;
    equipment: number;
    directExpenses: number;
    cashbookOutflows: number;
  };
  totalSpent: number;
  today: {
    labourCount: number;
    labourCost: number;
    directExpenses: number;
    materialPurchases: number;
    cashbookDebits: number;
    equipmentCost: number;
    totalTodaySpend: number;
  };
}

/**
 * Single source of truth for project spending across:
 * 1. Labour logs & worker wages
 * 2. Procurement (Purchase Orders & Direct Material Entries: APPROVED, SENT, DELIVERED, PARTIAL)
 * 3. Equipment rental, fuel, operator & maintenance costs + daily logs
 * 4. Project Expenses (excluding LABOUR_LOG_* shadow rows and REJECTED/CANCELLED)
 * 5. Standalone Cashbook DEBIT outflows (excluding PO/PO-due shadow entries to prevent double-counting)
 */
export async function calculateProjectSpendingSnapshot(projectId: string): Promise<ProjectSpendingSnapshot> {
  const categorySpending: Record<string, number> = {
    LABOUR: 0,
    MATERIALS: 0,
    EQUIPMENT: 0,
    SUBCONTRACT: 0,
    OVERHEAD: 0,
    CONTINGENCY: 0,
    OTHER: 0,
  };

  const snapshot: ProjectSpendingSnapshot = {
    categorySpending,
    breakdown: { materials: 0, labour: 0, equipment: 0, directExpenses: 0, cashbookOutflows: 0 },
    totalSpent: 0,
    today: {
      labourCount: 0,
      labourCost: 0,
      directExpenses: 0,
      materialPurchases: 0,
      cashbookDebits: 0,
      equipmentCost: 0,
      totalTodaySpend: 0,
    },
  };

  try {
    const { dayStart, nextDayStart, utcDayStart, nextUtcDayStart } = getIstDayWindow();
    const sites = await prisma.site.findMany({
      where: { project_id: projectId },
      select: { id: true },
    });
    const siteIds = sites.map((s) => s.id);
    const siteScope = siteIds.length > 0 ? [{ site_id: { in: siteIds } }] : [];

    const [
      labourLogs,
      purchaseOrders,
      equipmentList,
      todayEquipmentLogs,
      expenses,
      cashbookOutflows,
      poLinkedDues,
    ] = await Promise.all([
      siteIds.length > 0
        ? prisma.labourLog.findMany({
            where: { site_id: { in: siteIds } },
            include: { category: true },
          })
        : [],
      prisma.purchaseOrder.findMany({
        where: {
          OR: [{ project_id: projectId }, ...siteScope],
          status: { in: ["APPROVED", "SENT", "DELIVERED", "PARTIAL"] },
        },
        select: {
          po_number: true,
          total_amount: true,
          delivery_date: true,
          created_at: true,
          notes: true,
        },
      }),
      prisma.equipment.findMany({
        where: { OR: [{ project_id: projectId }, ...siteScope] },
        select: { rental_cost: true, fuel_cost: true, operator_cost: true, maintenance_cost: true },
      }),
      siteIds.length > 0
        ? prisma.equipmentLog.findMany({
            where: {
              equipment: { OR: [{ project_id: projectId }, { site_id: { in: siteIds } }] },
              date: { gte: dayStart, lt: nextDayStart },
            },
            include: { equipment: true },
          })
        : [],
      prisma.expense.findMany({
        where: {
          OR: [{ project_id: projectId }, ...siteScope],
          status: { not: "REJECTED" },
        },
        select: { amount: true, category: true, date: true, reference_id: true },
      }),
      prisma.cashbook.findMany({
        where: {
          OR: [{ project_id: projectId }, ...siteScope],
          type: "DEBIT",
        },
        select: {
          amount: true,
          category: true,
          date: true,
          vendor_id: true,
          reference: true,
          description: true,
        },
      }),
      prisma.financeDue.findMany({
        where: { project_id: projectId, purchase_order_id: { not: null } },
        select: { title: true },
      }),
    ]);

    // A. Labour Logs (and IST today breakdown)
    for (const log of labourLogs) {
      let cost = 0;
      if (log.total_cost && log.total_cost > 0) {
        cost = log.total_cost;
      } else {
        const dailyWage = log.category?.daily_wage || 0;
        const otMult = log.category?.ot_multiplier || 1.5;
        const halfMult = log.category?.half_day_multiplier || 0.5;
        cost =
          (log.present_count || 0) * dailyWage +
          (log.half_day_count || 0) * (dailyWage * halfMult) +
          (log.ot_hours || 0) * ((dailyWage / 8) * otMult);
      }
      categorySpending.LABOUR += cost;
      snapshot.breakdown.labour += cost;

      if (log.date >= dayStart && log.date < nextDayStart) {
        snapshot.today.labourCount += (log.present_count || 0) + (log.half_day_count || 0);
        snapshot.today.labourCost += cost;
      }
    }

    // B. Procurement / Material Entries & Purchase Orders
    const poNumbers = new Set<string>();
    for (const po of purchaseOrders) {
      if (po.po_number) poNumbers.add(po.po_number);
      const amt = Number(po.total_amount) || 0;
      categorySpending.MATERIALS += amt;
      snapshot.breakdown.materials += amt;

      const isDirectEntry = Boolean(po.notes && po.notes.includes("DIRECT_MATERIAL_ENTRY"));
      const isToday = isDirectEntry
        ? (po.delivery_date
            ? po.delivery_date >= dayStart && po.delivery_date < nextDayStart
            : po.created_at >= utcDayStart && po.created_at < nextUtcDayStart)
        : po.created_at >= utcDayStart && po.created_at < nextUtcDayStart;

      if (isToday) {
        snapshot.today.materialPurchases += amt;
      }
    }

    // C. Equipment Costs
    for (const eq of equipmentList) {
      const amt =
        (eq.rental_cost || 0) +
        (eq.fuel_cost || 0) +
        (eq.operator_cost || 0) +
        (eq.maintenance_cost || 0);
      categorySpending.EQUIPMENT += amt;
      snapshot.breakdown.equipment += amt;
    }
    for (const eqLog of todayEquipmentLogs) {
      snapshot.today.equipmentCost +=
        (eqLog.running_hours || 0) * (eqLog.equipment?.operator_cost || 0) +
        (eqLog.fuel_used || 0) * (eqLog.equipment?.fuel_cost || 0) +
        (eqLog.equipment?.rental_cost || 0) / 30;
    }

    // D. Direct Expenses (skip LABOUR_LOG_* shadow duplicates already counted in A)
    for (const exp of expenses) {
      if (exp.reference_id && exp.reference_id.startsWith("LABOUR_LOG_")) continue;
      const amt = Number(exp.amount) || 0;
      const cat = normalizeBudgetCategory(exp.category);
      categorySpending[cat] = (categorySpending[cat] || 0) + amt;
      snapshot.breakdown.directExpenses += amt;

      if (exp.date >= dayStart && exp.date < nextDayStart) {
        snapshot.today.directExpenses += amt;
      }
    }

    // E. Standalone Cashbook Debits (all categories, skipping PO/due-settlement shadows)
    const poDueTitles = new Set(poLinkedDues.map((d) => d.title).filter(Boolean));
    for (const cb of cashbookOutflows) {
      if (isPoShadowCashbookEntry(cb, poNumbers, poDueTitles)) continue;
      const amt = Number(cb.amount) || 0;
      const cat = normalizeBudgetCategory(cb.category || "OVERHEAD");
      categorySpending[cat] = (categorySpending[cat] || 0) + amt;
      snapshot.breakdown.cashbookOutflows += amt;

      if (cb.date >= dayStart && cb.date < nextDayStart) {
        snapshot.today.cashbookDebits += amt;
      }
    }

    snapshot.totalSpent =
      snapshot.breakdown.labour +
      snapshot.breakdown.materials +
      snapshot.breakdown.equipment +
      snapshot.breakdown.directExpenses +
      snapshot.breakdown.cashbookOutflows;

    snapshot.today.totalTodaySpend =
      snapshot.today.labourCost +
      snapshot.today.materialPurchases +
      snapshot.today.equipmentCost +
      snapshot.today.directExpenses +
      snapshot.today.cashbookDebits;
  } catch (err) {
    console.error("Error computing project spending snapshot:", err);
  }

  return snapshot;
}

export async function calculateProjectCategorySpending(projectId: string): Promise<Record<string, number>> {
  const snapshot = await calculateProjectSpendingSnapshot(projectId);
  return snapshot.categorySpending;
}

/**
 * Synchronize persisted project.actual_cost and budget.spent rows in PostgreSQL
 * whenever procurement, expenses, cashbook, labour, or budgets mutate.
 */
export async function syncProjectFinancialSnapshots(projectId?: string | null): Promise<void> {
  if (!projectId) return;
  try {
    const [snapshot, budgets] = await Promise.all([
      calculateProjectSpendingSnapshot(projectId),
      prisma.budget.findMany({ where: { project_id: projectId }, select: { id: true, category: true } }),
    ]);

    await prisma.project.update({
      where: { id: projectId },
      data: { actual_cost: snapshot.totalSpent },
    });

    await Promise.all(
      budgets.map((b) => {
        const normCat = normalizeBudgetCategory(b.category.toString());
        const nextSpent = snapshot.categorySpending[normCat] ?? snapshot.categorySpending[b.category] ?? 0;
        return prisma.budget.update({
          where: { id: b.id },
          data: { spent: nextSpent },
        });
      })
    );
  } catch (err) {
    console.error("Failed syncing project financial snapshots:", err);
  }
}

/**
 * Get budgets for a project (or all), with live actual spending and no fake dummy data.
 */
export async function getBudgets(projectId?: string) {
  const where: any = {};
  if (projectId) where.project_id = projectId;

  const budgets = await prisma.budget.findMany({
    where,
    include: {
      project: { select: { id: true, name: true, budget: true } },
      creator: { select: { id: true, name: true } },
    },
    orderBy: { created_at: "asc" },
  });

  const projectSpendingCache: Record<string, Record<string, number>> = {};
  const getSpendingForProject = async (pId: string) => {
    if (!projectSpendingCache[pId]) {
      projectSpendingCache[pId] = await calculateProjectCategorySpending(pId);
    }
    return projectSpendingCache[pId];
  };

  const resolved = await Promise.all(
    budgets.map(async (b) => {
      const liveSpending = await getSpendingForProject(b.project_id);
      let normCat = b.category.toString().toUpperCase();
      if (normCat === "MATERIAL") normCat = "MATERIALS";
      if (normCat === "SUBCONTRACTS") normCat = "SUBCONTRACT";
      if (normCat === "GENERAL" || normCat === "OFFICE") normCat = "OVERHEAD";

      const spent = liveSpending[normCat] ?? (liveSpending[b.category] || b.spent || 0);
      const remaining = b.allocated - spent;
      const utilization = b.allocated > 0 ? Math.round((spent / b.allocated) * 100) : 0;
      const isOverrun = spent > b.allocated && b.allocated > 0;
      const overrunAmount = isOverrun ? spent - b.allocated : 0;

      return {
        ...b,
        spent,
        remaining,
        utilization,
        is_overrun: isOverrun,
        overrun_amount: overrunAmount,
      };
    })
  );

  return resolved;
}


export async function getBudgetById(id: string) {
  const budget = await prisma.budget.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, name: true, budget: true } },
      creator: { select: { id: true, name: true } },
    },
  });

  if (!budget) return null;

  const liveSpending = await calculateProjectCategorySpending(budget.project_id);
  const spent = liveSpending[budget.category] || budget.spent || 0;
  return {
    ...budget,
    spent,
    remaining: budget.allocated - spent,
    utilization: budget.allocated > 0 ? Math.round((spent / budget.allocated) * 100) : 0,
  };
}

/**
 * Create or Upsert a Budget Category for a Project
 */
export async function createBudget(data: z.infer<typeof CreateBudgetSchema>, userId: string) {
  // Check if a budget with this category already exists for the project
  const existing = await prisma.budget.findFirst({
    where: {
      project_id: data.project_id,
      category: data.category as any,
    },
  });

  let budgetRecord;
  if (existing) {
    budgetRecord = await prisma.budget.update({
      where: { id: existing.id },
      data: {
        allocated: data.allocated,
        description: data.description,
      },
      include: {
        project: { select: { id: true, name: true } },
      },
    });
  } else {
    budgetRecord = await prisma.budget.create({
      data: {
        project_id: data.project_id,
        category: data.category as any,
        allocated: data.allocated,
        spent: data.spent || 0,
        description: data.description,
        created_by: userId,
      },
      include: {
        project: { select: { id: true, name: true } },
      },
    });
  }

  // Synchronize project.budget with total allocated budgets & category spent
  await syncProjectTotalBudget(data.project_id);
  await syncProjectFinancialSnapshots(data.project_id);

  return budgetRecord;
}

export async function updateBudget(id: string, data: z.infer<typeof UpdateBudgetSchema>) {
  const updated = await prisma.budget.update({
    where: { id },
    data: data as any,
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  await syncProjectTotalBudget(updated.project_id);
  await syncProjectFinancialSnapshots(updated.project_id);
  return updated;
}

export async function deleteBudget(id: string) {
  const existing = await prisma.budget.findUnique({
    where: { id },
    select: { project_id: true }
  });

  const deleted = await prisma.budget.delete({ where: { id } });

  if (existing) {
    await syncProjectTotalBudget(existing.project_id);
  }
  return deleted;
}

/**
 * Keep project.budget in sync with total allocated category budgets
 */
async function syncProjectTotalBudget(projectId: string) {
  const allBudgets = await prisma.budget.findMany({
    where: { project_id: projectId },
    select: { allocated: true },
  });
  const totalAllocated = allBudgets.reduce((s, b) => s + b.allocated, 0);
  if (totalAllocated > 0) {
    await prisma.project.update({
      where: { id: projectId },
      data: { budget: totalAllocated },
    });
  }
}

/**
 * 1-Click Quick Preset Setup for Indian Construction:
 * - Materials: 45%
 * - Labour: 25%
 * - Subcontracts: 12%
 * - Equipment: 8%
 * - Overheads: 5%
 * - Contingency: 5%
 */
export async function applyRecommendedPreset(projectId: string, totalBudget: number, userId: string) {
  const splits: { category: any; pct: number; label: string }[] = [
    { category: "MATERIALS", pct: 0.45, label: "Cement, steel, sand, aggregate, bricks and materials" },
    { category: "LABOUR", pct: 0.25, label: "Daily muster wages, mason, helper, and skilled workforce" },
    { category: "SUBCONTRACT", pct: 0.12, label: "Contractors, plumbing, electrical, and fabrication works" },
    { category: "EQUIPMENT", pct: 0.08, label: "JCB, mixer, crane rentals, fuel, and machinery" },
    { category: "OVERHEAD", pct: 0.05, label: "Site office, tea, permits, water, and administration" },
    { category: "CONTINGENCY", pct: 0.05, label: "Emergency price buffer and unexpected site expenses" },
  ];

  const results = [];
  for (const s of splits) {
    const allocated = Math.round(totalBudget * s.pct);
    const existing = await prisma.budget.findFirst({
      where: { project_id: projectId, category: s.category }
    });

    if (existing) {
      const u = await prisma.budget.update({
        where: { id: existing.id },
        data: { allocated, description: s.label }
      });
      results.push(u);
    } else {
      const c = await prisma.budget.create({
        data: {
          project_id: projectId,
          category: s.category,
          allocated,
          spent: 0,
          description: s.label,
          created_by: userId
        }
      });
      results.push(c);
    }
  }

  // Update project total budget & actuals
  await prisma.project.update({
    where: { id: projectId },
    data: { budget: totalBudget }
  });
  await syncProjectFinancialSnapshots(projectId);

  return getBudgets(projectId);
}

/**
 * Comprehensive summary of project budget vs actual and money leakages
 */
export async function getProjectBudgetSummary(projectId: string) {
  const budgets = await getBudgets(projectId);
  const liveSpending = await calculateProjectCategorySpending(projectId);

  const totalAllocated = budgets.reduce((sum, b) => sum + b.allocated, 0);
  const totalSpent = budgets.reduce((sum, b) => sum + b.spent, 0);
  const variance = totalAllocated - totalSpent;
  const utilizationRate = totalAllocated > 0 ? Math.round((totalSpent / totalAllocated) * 100) : 0;

  // Detect money leakages (categories where spent exceeds budget)
  const leakages = budgets
    .filter((b) => b.allocated > 0 && b.spent > b.allocated)
    .map((b) => ({
      category: b.category,
      allocated: b.allocated,
      spent: b.spent,
      leakage_amount: b.spent - b.allocated,
      utilization: b.utilization,
    }));

  const totalLeakage = leakages.reduce((sum, l) => sum + l.leakage_amount, 0);

  return {
    total_allocated: totalAllocated,
    total_spent: totalSpent,
    variance,
    utilization_rate: utilizationRate,
    has_leakage: leakages.length > 0,
    total_leakage_amount: totalLeakage,
    leakages,
    by_category: budgets.map((b) => ({
      id: b.id,
      category: b.category,
      allocated: b.allocated,
      spent: b.spent,
      remaining: b.remaining,
      utilization: b.utilization,
      is_overrun: b.is_overrun,
      overrun_amount: b.overrun_amount,
    })),
  };
}
