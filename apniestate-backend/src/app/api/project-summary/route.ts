// @ts-nocheck
import { NextRequest } from "next/server";
// Force rebuild to clear turbopack cache
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";
import { calculateProjectSpendingSnapshot, getIstDayWindow } from "@/modules/budgets/budgets.service";
import { assertProjectAccess, isOrgFinanceRole } from "@/modules/finance/expense-auth";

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
        project_assignments: {
          where: { role: { in: ['SITE_SUPERVISOR', 'PROJECT_MANAGER'] } },
          include: { user: { select: { name: true } } }
        }
      }
    });

    if (!project) {
      return Response.json({ message: "Project not found" }, { status: 404 });
    }

    const siteIds = project.sites.map(s => s.id);
    const { dayStart: today, nextDayStart: tomorrow } = getIstDayWindow();

    // Unified real-time spending snapshot (Materials + POs + Labour + Expenses + Cashbook + Equipment)
    const spendingSnapshot = await calculateProjectSpendingSnapshot(projectId);
    const labourCount = spendingSnapshot.today.labourCount;
    const labourCost = spendingSnapshot.today.labourCost;
    const equipmentCost = spendingSnapshot.today.equipmentCost;

    // Pending material requests
    const pendingMaterialRequests = await prisma.materialRequest.count({
      where: {
        site_id: { in: siteIds },
        status: "SUBMITTED"
      }
    });

    // Pending vendor payments (unpaid invoices + unpaid procurement dues for this project)
    const [unpaidInvoices, unpaidVendorDues] = await Promise.all([
      prisma.invoice.findMany({
        where: {
          project_id: project.id,
          status: { in: ["DRAFT", "PENDING", "APPROVED", "SENT", "OVERDUE"] }
        }
      }),
      prisma.financeDue.findMany({
        where: {
          project_id: project.id,
          due_type: "VENDOR_PURCHASE",
          status: { in: ["UNPAID", "PARTIAL"] },
        }
      }),
    ]);
    const pendingVendorPayments = unpaidInvoices.length + unpaidVendorDues.length;
    const pendingVendorPaymentAmount =
      unpaidInvoices.reduce((sum, inv) => sum + (inv.total || inv.amount || 0), 0) +
      unpaidVendorDues.reduce((sum, d) => sum + (d.remaining_amount || 0), 0);

    // Materials received today (inventory transactions IN / GRN_RECEIPT today)
    const materialsReceivedToday = await prisma.inventoryTransaction.count({
      where: {
        item: { site_id: { in: siteIds } },
        type: { in: ["IN", "GRN_RECEIPT"] },
        created_at: { gte: today, lt: tomorrow }
      }
    });

    // Equipment running today
    const todayEquipmentLogs = siteIds.length > 0
      ? await prisma.equipmentLog.findMany({
          where: {
            equipment: { OR: [{ project_id: projectId }, { site_id: { in: siteIds } }] },
            date: { gte: today, lt: tomorrow }
          },
          select: { status: true }
        })
      : [];
    const equipmentRunning = todayEquipmentLogs.filter(l => l.status === 'RUNNING').length;

    // === NEEDS ATTENTION (ALERTS) ===
    const alerts: any[] = [];

    // Low stock items are calculated manually below

    // Low stock alert check
    const allInventory = await prisma.inventoryItem.findMany({
      where: { site_id: { in: siteIds } },
      include: { material: { select: { name: true, unit: true } }, site: { select: { name: true } } }
    });
    const actualLowStock = allInventory.filter(item => item.quantity <= item.min_quantity);

    for (const item of actualLowStock) {
      alerts.push({
        type: "LOW_STOCK",
        message: `${item.material.name} stock low at ${item.site.name} (${item.quantity} ${item.material.unit} left)`,
        link: "/purchase?tab=materials",
        severity: "error"
      });
    }

    // Pending vendor payments (critical finance only)
    if (canSeeFinance && pendingVendorPayments > 0) {
      alerts.push({
        type: "VENDOR_PAYMENT",
        message: `${pendingVendorPayments} vendor payment${pendingVendorPayments > 1 ? 's' : ''} due`,
        link: "/payments",
        severity: "warning"
      });
    }

    // No DPR submitted today
    const todayDprCount = await prisma.dailyReport.count({
      where: {
        site_id: { in: siteIds },
        report_date: { gte: today, lt: tomorrow }
      }
    });
    const activeSites = project.sites.filter(s => s.status === "IN_PROGRESS");
    if (todayDprCount < activeSites.length && activeSites.length > 0) {
      const missing = activeSites.length - todayDprCount;
      alerts.push({
        type: "NO_DPR",
        message: `${missing} site${missing > 1 ? 's' : ''} missing DPR today`,
        link: "/progress?tab=dpr",
        severity: "warning"
      });
    }

    // Equipment under maintenance
    const maintenanceEquipment = await prisma.equipment.count({
      where: { site_id: { in: siteIds }, status: "UNDER_MAINTENANCE" }
    });
    if (maintenanceEquipment > 0) {
      alerts.push({
        type: "EQUIPMENT_MAINTENANCE",
        message: `${maintenanceEquipment} equipment under maintenance`,
        link: "/equipment",
        severity: "warning"
      });
    }

    // Use unified Total Spend across Procurement, Expenses, Cashbook, Equipment & Labour
    const calculatedTotalSpent = spendingSnapshot.totalSpent;

    // Budget nearing limit (critical finance only)
    const totalBudget = project.budget || 0;
    if (canSeeFinance && totalBudget > 0) {
      const rawPct = (calculatedTotalSpent / totalBudget) * 100;
      const pct = rawPct > 0 && rawPct < 1 ? parseFloat(rawPct.toFixed(2)) : Math.round(rawPct);
      if (pct >= 85) {
        alerts.push({
          type: "BUDGET_LIMIT",
          message: `Budget ${pct}% utilized (₹${calculatedTotalSpent.toLocaleString('en-IN')} of ₹${totalBudget.toLocaleString('en-IN')})`,
          link: "/budgets",
          severity: pct >= 100 ? "error" : "warning"
        });
      }
    }

    // === PROJECT PROGRESS ===
    const milestones = await prisma.milestone.findMany({
      where: { project_id: projectId },
      orderBy: { target_date: "asc" }
    });

    const currentMilestone = milestones.find(m => m.status !== "COMPLETED") || null;
    const completedMilestones = milestones.filter(m => m.status === "COMPLETED").length;
    const nextMilestoneIdx = currentMilestone
      ? milestones.indexOf(currentMilestone) + 1
      : milestones.length;
    const nextMilestone = milestones[nextMilestoneIdx] || null;

    const recentDprs = await prisma.dailyReport.findMany({
      where: {
        project_id: projectId,
        deleted_at: null,
      },
      orderBy: [{ report_date: "desc" }, { created_at: "desc" }],
      take: 5,
      include: {
        site: { select: { name: true } },
        submitter: { select: { name: true, role: true } },
        milestone: { select: { name: true } },
      },
    });
    const recentDpr = recentDprs[0] || null;

    const supervisorProblems: Array<{
      id: string;
      source: "MILESTONE" | "DPR";
      title: string;
      problemStatement: string | null;
      pendingReason: string | null;
      date: string;
      siteName?: string | null;
      reporterName?: string | null;
      link: string;
    }> = [];

    for (const m of milestones) {
      const prob = m.problem_statement?.trim() || null;
      const pend = m.pending_reason?.trim() || null;
      if (prob || pend) {
        supervisorProblems.push({
          id: `ms-${m.id}`,
          source: "MILESTONE",
          title: m.name,
          problemStatement: prob,
          pendingReason: pend,
          date: (m.supervisor_submitted_at || m.updated_at).toISOString(),
          siteName: null,
          reporterName: project.sites[0]?.supervisor?.name || null,
          link: "/progress?tab=timeline",
        });
      }
    }

    for (const d of recentDprs) {
      const delay = d.reasons_for_delay?.trim() || null;
      const issuesText =
        typeof d.issues_faced === "string"
          ? d.issues_faced.trim()
          : Array.isArray(d.issues_faced) && d.issues_faced.length > 0
          ? d.issues_faced.map((x: any) => (typeof x === "string" ? x : x?.description || x?.title || "")).filter(Boolean).join(", ")
          : null;
      const safetyObs = d.safety_observations?.trim() || null;
      const problemText = issuesText || safetyObs || null;
      if (problemText || delay) {
        supervisorProblems.push({
          id: `dpr-${d.id}`,
          source: "DPR",
          title: d.site?.name ? `DPR · ${d.site.name}` : "Daily Progress Report",
          problemStatement: problemText,
          pendingReason: delay,
          date: (d.report_date || d.created_at).toISOString(),
          siteName: d.site?.name || null,
          reporterName: d.submitter?.name || null,
          link: "/progress?tab=dpr",
        });
      }
    }

    supervisorProblems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    // === RECENT ACTIVITY ===
    const recentActivity = await prisma.activityLog.findMany({
      where: {
        entity_type: {
          in: ["Expense", "MaterialRequest", "PurchaseOrder", "Attendance", "DailyReport", "Invoice", "Inventory", "Equipment", "Cashbook", "Worker"]
        }
      },
      orderBy: { created_at: "desc" },
      take: 10,
      include: { user: { select: { name: true } } }
    });



    // Overdue Milestones check
    const overdueMilestones = milestones.filter(m => m.status !== "COMPLETED" && new Date(m.target_date) < today);
    if (overdueMilestones.length > 0) {
      alerts.push({
        type: "MILESTONE_OVERDUE",
        message: `${overdueMilestones.length} milestone${overdueMilestones.length > 1 ? 's are' : ' is'} overdue`,
        link: "/progress?tab=timeline",
        severity: "error"
      });
    }

    const filteredRecentActivity = canSeeFinance
      ? recentActivity
      : recentActivity.filter((a) => !["Expense", "Invoice", "Cashbook", "PurchaseOrder"].includes(a.entity_type));

    return ok({
      financeRestricted: !canSeeFinance,
      project: {
        id: project.id,
        name: project.name,
        status: project.status,
        budget: canSeeFinance ? project.budget : null,
        actual_cost: canSeeFinance ? calculatedTotalSpent : null,
        start_date: project.start_date,
        end_date: project.end_date,
        progress_percentage: project.progress_percentage || 0,
        manager: project.manager?.name || project.project_assignments?.find(a => a.role === 'PROJECT_MANAGER')?.user?.name || "Unassigned",
        supervisor: project.project_assignments?.find(a => a.role === 'SITE_SUPERVISOR')?.user?.name || project.sites[0]?.supervisor?.name || "Unassigned",
        sitesCount: project.sites.length,
        activeSitesCount: activeSites.length,
      },
      todaySummary: {
        labourCount,
        labourCost: canSeeFinance ? labourCost : null,
        todayExpense: canSeeFinance ? spendingSnapshot.today.totalTodaySpend : null,
        pendingMaterialRequests,
        pendingVendorPayments: canSeeFinance ? pendingVendorPayments : 0,
        pendingVendorPaymentAmount: canSeeFinance ? pendingVendorPaymentAmount : null,
        materialsReceivedToday,
        equipmentRunning,
      },
      projectIntelligence: {
        budget: canSeeFinance ? (project.budget || 0) : null,
        actualSpend: canSeeFinance ? calculatedTotalSpent : null,
        remainingBudget: canSeeFinance ? Math.max(0, (project.budget || 0) - calculatedTotalSpent) : null,
        todayLabourCost: canSeeFinance ? labourCost : null,
        pendingPaymentExposure: canSeeFinance ? pendingVendorPaymentAmount : null,
        pendingPaymentCount: canSeeFinance ? pendingVendorPayments : 0,
        lowStockCount: actualLowStock.length,
        lowStockItems: actualLowStock.slice(0, 5).map(item => ({
          name: item.material.name,
          unit: item.material.unit,
          quantity: item.quantity,
          minQuantity: item.min_quantity,
          site: item.site.name
        })),
        procurementDelayCount: 0,
        overdueMilestoneCount: overdueMilestones.length,
        overdueMilestones: overdueMilestones.map(m => ({
          name: m.name,
          targetDate: m.target_date
        })),
        materialVariances: []
      },
      alerts,
      progress: {
        currentMilestone: currentMilestone ? { name: currentMilestone.name, targetDate: currentMilestone.target_date, status: currentMilestone.status } : null,
        completionPercent: project.progress_percentage || (milestones.length > 0 ? Math.round((completedMilestones / milestones.length) * 100) : 0),
        nextMilestone: nextMilestone ? { name: nextMilestone.name, targetDate: nextMilestone.target_date } : null,
        recentDpr: recentDpr ? {
          date: recentDpr.report_date,
          summary: recentDpr.summary,
          site: recentDpr.site?.name,
        } : null,
        recentDprs: recentDprs.slice(0, 3).map((d) => ({
          id: d.id,
          date: d.report_date,
          summary: d.summary || d.work_completed || "",
          site: d.site?.name || "Site",
          submitter: d.submitter?.name || "Team",
          status: d.status,
          reasonsForDelay: d.reasons_for_delay || null,
        })),
        supervisorProblems: supervisorProblems.slice(0, 5),
        totalMilestones: milestones.length,
        completedMilestones,
      },
      recentActivity: filteredRecentActivity.map(a => ({
        id: a.id,
        type: a.entity_type,
        action: a.action,
        description: `${a.user?.name || 'Someone'} ${a.action.toLowerCase()}d ${a.entity_type}`,
        metadata: canSeeFinance ? a.metadata : undefined,
        time: a.created_at,
      }))
    });
  } catch (error: any) {
    console.error("Project summary error:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
