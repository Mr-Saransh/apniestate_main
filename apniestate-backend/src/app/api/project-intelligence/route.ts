import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";
import { calculateProjectSpendingSnapshot, getIstDayWindow } from "@/modules/budgets/budgets.service";
import { calculateScheduleStatus } from "@/lib/schedule";
import { assertProjectAccess, isOrgFinanceRole } from "@/modules/finance/expense-auth";

/**
 * GET /api/project-intelligence?project_id=xxx
 * 
 * Returns comprehensive project intelligence data including:
 * - Health scores (deterministic, rule-based across finance, schedule & operations)
 * - Low stock alerts
 * - Milestone progress
 * - Bottleneck & money leakage detection
 */
export const GET = withAuth(async (req: NextRequest, user) => {
  try {
    const url = new URL(req.url);
    const projectId = url.searchParams.get("project_id");

    if (!projectId) {
      return Response.json({ message: "project_id is required" }, { status: 400 });
    }

    const access = await assertProjectAccess(user, projectId);
    if (!access.ok) {
      return Response.json({ message: access.error }, { status: access.status });
    }
    const canSeeFinance = isOrgFinanceRole(user.role);

    // Verify project exists and user has access
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        manager: { select: { name: true } },
        sites: { include: { supervisor: { select: { name: true } } } },
      },
    });

    if (!project) {
      return Response.json({ message: "Project not found" }, { status: 404 });
    }

    const siteIds = project.sites.map((s) => s.id);
    const { dayStart: today, nextDayStart: tomorrow } = getIstDayWindow();

    // ═══════════════════════════════════════════════════════════
    // 1. FINANCE & BUDGET DATA (Unified source of truth)
    // ═══════════════════════════════════════════════════════════
    const spendingSnapshot = await calculateProjectSpendingSnapshot(projectId);
    const totalExpenses = spendingSnapshot.breakdown.directExpenses;
    const totalPurchases = spendingSnapshot.breakdown.materials;
    const totalEquipmentCost = spendingSnapshot.breakdown.equipment;
    const totalLabourCost = spendingSnapshot.breakdown.labour;
    const actualSpend = spendingSnapshot.totalSpent;
    const totalBudget = project.budget || 0;
    const budgetUtilization = totalBudget > 0 ? Math.round((actualSpend / totalBudget) * 100) : 0;

    // Live connected spending per category across labour logs, purchase orders, equipment, expenses, and cashbook
    const categorySpending = spendingSnapshot.categorySpending;
    const budgets = await prisma.budget.findMany({ where: { project_id: projectId } });

    const categoryLabels: Record<string, string> = {
      MATERIALS: "Materials (Cement, Steel, Sand)",
      MATERIAL: "Materials (Cement, Steel, Sand)",
      LABOUR: "Labour & Workforce",
      EQUIPMENT: "Equipment & Machinery",
      SUBCONTRACT: "Subcontracts & Contractors",
      SUBCONTRACTS: "Subcontracts & Contractors",
      OVERHEAD: "Site Overheads & Office",
      GENERAL: "Site Overheads & Office",
      OFFICE: "Site Overheads & Office",
      CONTINGENCY: "Contingency & Buffer",
      OTHER: "Other Expenses",
    };

    const budgetBreakdown = budgets.map((b) => {
      let normCat = b.category.toString().toUpperCase();
      if (normCat === "MATERIAL") normCat = "MATERIALS";
      if (normCat === "SUBCONTRACTS") normCat = "SUBCONTRACT";
      if (normCat === "GENERAL" || normCat === "OFFICE") normCat = "OVERHEAD";

      const spent = categorySpending[normCat] ?? (categorySpending[b.category] || b.spent || 0);
      const remaining = b.allocated - spent;
      const utilization = b.allocated > 0 ? Math.round((spent / b.allocated) * 100) : 0;
      const isOverrun = spent > b.allocated && b.allocated > 0;
      const overrunAmount = isOverrun ? spent - b.allocated : 0;

      return {
        id: b.id,
        category: b.category,
        name: categoryLabels[b.category] || b.category,
        allocated: b.allocated,
        spent,
        remaining,
        utilization,
        isOverrun,
        overrunAmount,
      };
    });


    // Pending payment exposure
    const unpaidInvoices = await prisma.invoice.findMany({
      where: {
        project_id: projectId,
        status: { in: ["DRAFT", "PENDING", "APPROVED", "SENT", "OVERDUE"] },
      },
    });
    const pendingPaymentExposure = unpaidInvoices.reduce((sum, inv) => sum + (inv.total || inv.amount || 0), 0);

    // ═══════════════════════════════════════════════════════════
    // 2. PLANNED MATERIAL / BOQ TRACKING DISABLED (Materials are entry-based)
    // ═══════════════════════════════════════════════════════════
    const qomVariances: any[] = [];
    const workTables: any[] = [];
    const workTableStats = {
      totalTables: 0,
      optimalTables: 0,
      watchTables: 0,
      criticalTables: 0,
      totalPlannedCost: 0,
      totalUsedCost: 0,
      overallPercentUsed: 0,
    };

    // ═══════════════════════════════════════════════════════════
    // 3. MILESTONES — PLANNED VS ACTUAL
    // ═══════════════════════════════════════════════════════════
    const milestones = await prisma.milestone.findMany({
      where: { project_id: projectId },
      orderBy: { target_date: "asc" },
    });

    const milestoneComparison = milestones.map((m) => {
      const plannedProgress = 100; // Each milestone should reach 100%
      const actualProgress = m.progress_percentage || (m.status === "COMPLETED" ? 100 : 0);
      const variance = actualProgress - plannedProgress;
      
      const schedule = calculateScheduleStatus({
        status: m.status,
        planned_start_date: m.planned_start_date,
        planned_end_date: m.planned_end_date || m.target_date,
        target_date: m.target_date,
        actual_start_date: m.actual_start_date,
        actual_end_date: m.actual_end_date || m.actual_date,
        actual_date: m.actual_date,
        progress_percentage: m.progress_percentage
      });

      const isOverdue = schedule.scheduleStatus === "DELAYED";
      const daysOverdue = schedule.daysVariance > 0 ? schedule.daysVariance : 0;

      return {
        id: m.id,
        name: m.name,
        targetDate: m.target_date,
        plannedStartDate: m.planned_start_date,
        plannedEndDate: m.planned_end_date || m.target_date,
        actualStartDate: m.actual_start_date,
        actualEndDate: m.actual_end_date || m.actual_date,
        actualDate: m.actual_date,
        status: m.status,
        scheduleStatus: schedule.scheduleStatus,
        plannedProgress,
        actualProgress,
        variance,
        isOverdue,
        daysOverdue,
        weight: m.weight || 1,
      };
    });

    // Overall schedule variance
    const totalWeight = milestones.reduce((s, m) => s + (m.weight || 1), 0);
    const weightedActual = milestones.reduce((s, m) => {
      const progress = m.progress_percentage || (m.status === "COMPLETED" ? 100 : 0);
      return s + progress * (m.weight || 1);
    }, 0);
    const overallScheduleProgress = totalWeight > 0 ? Math.round(weightedActual / totalWeight) : 0;
    const overdueMilestones = milestoneComparison.filter((m) => m.isOverdue);

    // ═══════════════════════════════════════════════════════════
    // 4. INVENTORY LOW STOCK ALERTS (Procurement tracking removed)
    // ═══════════════════════════════════════════════════════════
    const allInventory = siteIds.length > 0
      ? await prisma.inventoryItem.findMany({
          where: { site_id: { in: siteIds } },
          include: {
            material: { select: { name: true, unit: true, reorder_level: true } },
            site: { select: { name: true } },
          },
        })
      : [];
    const lowStockItems = allInventory.filter((item) => item.quantity <= item.min_quantity);

    // ═══════════════════════════════════════════════════════════
    // 5. WORKFORCE / OPERATIONS
    // ═══════════════════════════════════════════════════════════
    const todayLabourLogs = siteIds.length > 0
      ? await prisma.labourLog.findMany({
          where: { site_id: { in: siteIds }, date: { gte: today, lt: tomorrow } },
          include: { category: true },
        })
      : [];
    let todayLabourCount = 0;
    let todayLabourCost = 0;
    for (const log of todayLabourLogs) {
      todayLabourCount += (log.present_count || 0) + (log.half_day_count || 0);
      if (log.total_cost && log.total_cost > 0) {
        todayLabourCost += log.total_cost;
      } else if (log.category && log.category.daily_wage > 0) {
        todayLabourCost += (log.present_count || 0) * log.category.daily_wage +
          (log.half_day_count || 0) * (log.category.daily_wage * (log.category.half_day_multiplier || 0.5)) +
          (log.ot_hours || 0) * ((log.category.daily_wage / 8) * (log.category.ot_multiplier || 1.5));
      }
    }

    const todayDprCount = siteIds.length > 0
      ? await prisma.dailyReport.count({
          where: { site_id: { in: siteIds }, report_date: { gte: today, lt: tomorrow } },
        })
      : 0;
    const activeSites = project.sites.filter((s) => s.status === "IN_PROGRESS");
    const equipmentRunning = siteIds.length > 0
      ? await prisma.equipment.count({
          where: { site_id: { in: siteIds }, status: "IN_USE" },
        })
      : 0;

    // ═══════════════════════════════════════════════════════════
    // 6. HEALTH SCORES (Deterministic, rule-based)
    // ═══════════════════════════════════════════════════════════

    // Finance Score
    let financeScore = 100;
    if (totalBudget > 0) {
      if (budgetUtilization > 100) financeScore = Math.max(25, 60 - (budgetUtilization - 100));
      else if (budgetUtilization > 90) financeScore = 68;
      else if (budgetUtilization > 75 && overallScheduleProgress < 50) financeScore = 72;
    }
    if (pendingPaymentExposure > 200000 || unpaidInvoices.length > 5) {
      financeScore = Math.max(30, financeScore - 15);
    }

    // Schedule Score
    let scheduleScore = 100;
    if (overdueMilestones.length > 0) {
      scheduleScore = Math.max(30, 80 - overdueMilestones.length * 20);
    } else {
      const nextMilestone = milestones.find((m) => m.status !== "COMPLETED");
      if (nextMilestone) {
        const daysToNext = Math.ceil((new Date(nextMilestone.target_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        if (daysToNext <= 3 && daysToNext >= 0) scheduleScore = 78;
      }
    }

    // Operations Score
    let opsScore = 100;
    if (todayLabourCount === 0) opsScore = 65;
    else if (todayDprCount < activeSites.length && activeSites.length > 0) opsScore = 80;

    const compositeScore = Math.round(
      financeScore * 0.35 + scheduleScore * 0.35 + opsScore * 0.3
    );

    let overallStatus = "Optimal";
    if (compositeScore < 60) overallStatus = "Critical";
    else if (compositeScore < 75) overallStatus = "Watch";
    else if (compositeScore < 90) overallStatus = "Stable";

    // ═══════════════════════════════════════════════════════════
    // 7. BOTTLENECK DETECTION
    // ═══════════════════════════════════════════════════════════
    const bottlenecks: any[] = [];

    // Schedule behind + Labour below
    if (overdueMilestones.length > 0 && todayLabourCount === 0) {
      bottlenecks.push({
        type: "MANPOWER",
        title: "Potential Manpower Bottleneck",
        reason: "Schedule is behind approved timeline with zero workforce logged today",
        affectedArea: "Schedule & Workforce",
        severity: "high",
        action: "Review workforce allocation and consider increasing manpower deployment",
      });
    }

    // Schedule behind + Material shortage
    if (overdueMilestones.length > 0 && lowStockItems.length > 0) {
      bottlenecks.push({
        type: "MATERIAL",
        title: "Potential Material Bottleneck",
        reason: `Schedule delayed with ${lowStockItems.length} material(s) below minimum stock threshold`,
        affectedArea: "Schedule & Materials",
        severity: "high",
        action: "Record fresh material stock in Materials tab",
      });
    }

    // ═══════════════════════════════════════════════════════════
    // 8. MONEY LEAKAGE & COST OVERRUN DETECTION
    // ═══════════════════════════════════════════════════════════
    const moneyLeakageItems: any[] = [];

    // 1. Direct Category Overruns
    for (const b of budgetBreakdown) {
      if (b.isOverrun && b.overrunAmount > 0) {
        moneyLeakageItems.push({
          id: `overrun-${b.category}`,
          type: "BUDGET_OVERRUN",
          severity: "CRITICAL",
          category: b.name,
          title: `${b.name} exceeded budget by ₹${Math.round(b.overrunAmount).toLocaleString("en-IN")}`,
          amount: Math.round(b.overrunAmount),
          reason: `Actual spending of ₹${Math.round(b.spent).toLocaleString("en-IN")} has crossed the allocated budget of ₹${Math.round(b.allocated).toLocaleString("en-IN")} (${b.utilization}% spent).`,
          action: `Freeze further non-urgent ${b.name.toLowerCase()} expenses and verify site muster/invoices with the site supervisor.`,
        });
      }
    }

    // 2. Spending Pace vs Schedule Progress Mismatch (Premature Drain)
    const progressPct = project.progress_percentage || overallScheduleProgress || 0;
    for (const b of budgetBreakdown) {
      if (b.allocated > 0 && !b.isOverrun) {
        if (b.utilization >= 75 && progressPct <= 40) {
          const excessPaceAmount = Math.round(b.spent - (b.allocated * (progressPct / 100)));
          if (excessPaceAmount > 10000) {
            moneyLeakageItems.push({
              id: `pace-${b.category}`,
              type: "PREMATURE_SPENDING",
              severity: "WARNING",
              category: b.name,
              title: `${b.name} spending is running ahead of physical progress`,
              amount: excessPaceAmount,
              reason: `${b.utilization}% of the budget is spent, but project progress is only ${progressPct}%. Risk of severe budget shortfall before milestone completion.`,
              action: `Conduct a site physical audit to confirm materials and work done match billing claims.`,
            });
          }
        }
      }
    }

    // 3. Unbudgeted Spending Leakage
    const budgetedCategories = new Set(budgets.map(b => {
      let c = b.category.toString().toUpperCase();
      if (c === "MATERIAL") c = "MATERIALS";
      if (c === "SUBCONTRACTS") c = "SUBCONTRACT";
      if (c === "GENERAL" || c === "OFFICE") c = "OVERHEAD";
      return c;
    }));

    for (const [catKey, spentAmt] of Object.entries(categorySpending)) {
      if (spentAmt > 5000 && !budgetedCategories.has(catKey) && catKey !== "OTHER") {
        const catName = categoryLabels[catKey] || catKey;
        moneyLeakageItems.push({
          id: `unbudgeted-${catKey}`,
          type: "UNBUDGETED_SPEND",
          severity: "WARNING",
          category: catName,
          title: `Unbudgeted spending of ₹${Math.round(spentAmt).toLocaleString("en-IN")} in ${catName}`,
          amount: Math.round(spentAmt),
          reason: `Money was spent on ${catName.toLowerCase()}, but no budget was allocated for this category in project planning.`,
          action: `Set an approved budget head for this category in Finance Budgets to prevent unmonitored cash drain.`,
        });
      }
    }

    const totalMoneyLeakage = moneyLeakageItems.reduce((sum, item) => sum + (item.amount || 0), 0);
    const moneyLeakageData = {
      totalLeakageAmount: totalMoneyLeakage,
      leakageCount: moneyLeakageItems.length,
      riskLevel: totalMoneyLeakage > 100000 ? "CRITICAL" : totalMoneyLeakage > 25000 ? "HIGH" : totalMoneyLeakage > 0 ? "WATCH" : "OPTIMAL",
      items: moneyLeakageItems,
      categoryBreakdown: budgetBreakdown,
    };

    // ═══════════════════════════════════════════════════════════
    // 9. INSIGHTS & RECOMMENDED ACTIONS
    // ═══════════════════════════════════════════════════════════
    const insights: any[] = [];

    // Add money leakage insights first for visibility
    for (const leak of moneyLeakageItems) {
      insights.push({
        type: "MONEY_LEAKAGE",
        severity: leak.severity === "CRITICAL" ? "critical" : "warning",
        title: leak.title,
        detail: `${leak.reason} Estimated impact: ₹${leak.amount.toLocaleString("en-IN")}`,
        action: leak.action,
      });
    }

    // Schedule insights
    for (const m of overdueMilestones) {
      insights.push({
        type: "SCHEDULE_DELAY",
        severity: "critical",
        title: `"${m.name}" is ${m.daysOverdue} day(s) overdue`,
        detail: `Target: ${new Date(m.targetDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`,
        action: "Review affected milestone and assess workforce/material availability",
      });
    }

    // Low stock insights
    for (const item of lowStockItems.slice(0, 5)) {
      insights.push({
        type: "LOW_STOCK",
        severity: "warning",
        title: `${item.material?.name || "Material"} low stock at ${item.site?.name || "Site"}`,
        detail: `Current: ${item.quantity} ${item.material?.unit || "units"}, Min: ${item.min_quantity} ${item.material?.unit || "units"}`,
        action: "Add stock entry in Materials",
      });
    }

    // Finance insights
    if (budgetUtilization > 90) {
      insights.push({
        type: "BUDGET_CRITICAL",
        severity: "critical",
        title: `Budget utilization at ${budgetUtilization}%`,
        detail: `Spent: ₹${actualSpend.toLocaleString("en-IN")} of ₹${totalBudget.toLocaleString("en-IN")}`,
        action: "Review spending patterns and assess need for budget revision",
      });
    }

    // Operations insights
    if (todayLabourCount === 0 && activeSites.length > 0) {
      insights.push({
        type: "NO_WORKFORCE",
        severity: "warning",
        title: "No workforce attendance logged today",
        detail: `${activeSites.length} active site(s) with zero workforce recorded`,
        action: "Confirm site activity and ensure attendance is being marked",
      });
    }

    // ═══════════════════════════════════════════════════════════
    // 10. EXISTING SUGGESTIONS
    // ═══════════════════════════════════════════════════════════
    let suggestions: any[] = [];
    try {
      suggestions = await prisma.intelligenceSuggestion.findMany({
        where: { project_id: projectId, status: "SUGGESTED" },
        orderBy: { sort_order: "asc" },
      });
    } catch (sugErr) {
      console.warn("Could not query intelligence suggestions:", sugErr);
      suggestions = [];
    }

    const opsCompositeScore = Math.round(scheduleScore * 0.54 + opsScore * 0.46);
    const effectiveCompositeScore = canSeeFinance ? compositeScore : opsCompositeScore;
    let effectiveOverallStatus = "Optimal";
    if (effectiveCompositeScore < 60) effectiveOverallStatus = "Critical";
    else if (effectiveCompositeScore < 75) effectiveOverallStatus = "Watch";
    else if (effectiveCompositeScore < 90) effectiveOverallStatus = "Stable";

    const filteredInsights = canSeeFinance
      ? insights
      : insights.filter((ins) => ins.type !== "MONEY_LEAKAGE" && ins.type !== "BUDGET_CRITICAL");

    return ok({
      financeRestricted: !canSeeFinance,
      project: {
        id: project.id,
        name: project.name,
        status: project.status,
        budget: canSeeFinance ? project.budget : null,
        actualSpend: canSeeFinance ? actualSpend : null,
        startDate: project.start_date,
        endDate: project.end_date,
        progressPercentage: project.progress_percentage || 0,
      },
      health: {
        compositeScore: effectiveCompositeScore,
        overallStatus: effectiveOverallStatus,
        factors: {
          ...(canSeeFinance
            ? { finance: { score: financeScore, status: financeScore >= 90 ? "OPTIMAL" : financeScore >= 75 ? "WATCH" : "CRITICAL" } }
            : {}),
          procurement: { score: 100, status: "OPTIMAL" },
          schedule: { score: scheduleScore, status: scheduleScore >= 90 ? "OPTIMAL" : scheduleScore >= 75 ? "WATCH" : "CRITICAL" },
          operations: { score: opsScore, status: opsScore >= 90 ? "OPTIMAL" : opsScore >= 75 ? "WATCH" : "CRITICAL" },
        },
        budgetUtilization: canSeeFinance ? budgetUtilization : null,
        actualSpend: canSeeFinance ? actualSpend : null,
        totalBudget: canSeeFinance ? totalBudget : null,
        budgetBreakdown: canSeeFinance ? budgetBreakdown : [],
        pendingPaymentExposure: canSeeFinance ? pendingPaymentExposure : null,
        pendingPaymentCount: canSeeFinance ? unpaidInvoices.length : 0,
      },
      moneyLeakage: canSeeFinance
        ? moneyLeakageData
        : {
            totalLeakageAmount: null,
            leakageCount: 0,
            riskLevel: "RESTRICTED",
            items: [],
            categoryBreakdown: [],
          },
      qomVariances,
      workTables,
      workTableStats,
      milestoneComparison,
      overallScheduleProgress,
      procurement: {
        delayedPOs: [],
        lowStockItems: lowStockItems.slice(0, 10).map((item) => ({
          material: item.material?.name || "Material",
          unit: item.material?.unit || "units",
          current: item.quantity,
          minimum: item.min_quantity,
          site: item.site?.name || "Site",
        })),
        pendingRequests: 0,
      },
      workforce: {
        todayCount: todayLabourCount,
        todayCost: canSeeFinance ? todayLabourCost : null,
        dprSubmitted: todayDprCount,
        activeSites: activeSites.length,
        equipmentRunning,
      },
      bottlenecks,
      insights: filteredInsights,
      suggestions: canSeeFinance ? suggestions : [],
      milestonesExist: milestones.length > 0,
      hasBudget: canSeeFinance ? totalBudget > 0 : false,
      hasBoq: false,
    });
  } catch (error: any) {
    console.error("Project intelligence error:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});

