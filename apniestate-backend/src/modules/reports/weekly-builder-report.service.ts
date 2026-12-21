import { getCompanySubscription } from "../subscription/entitlement.service";
import { prisma } from "@/lib/prisma";
import { getCompanySettingJson, setCompanySettingJson } from "@/lib/company-settings";
import { mailerService, type EmailDispatchOptions } from "@/modules/auth/mailer.service";

export interface WeeklyReportPreferences {
  enabled: boolean;
  schedule_label: string;
  weekday: number; // 1 = Monday
  hour_ist: number; // 9 = 9:00 AM IST
}

export const DEFAULT_WEEKLY_PREFS: WeeklyReportPreferences = {
  enabled: true,
  schedule_label: "Every Monday at 9:00 AM IST",
  weekday: 1,
  hour_ist: 9,
};

export interface WeekWindow {
  startUtc: Date;
  endUtc: Date;
  label: string;
  isoWeekKey: string;
}

/**
 * Computes the previous completed Mon 00:00 IST -> Sun 23:59:59 IST window.
 */
export function getPreviousCompletedWeekIst(referenceDate: Date = new Date()): WeekWindow {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(referenceDate.getTime() + IST_OFFSET_MS);

  // Day of week in UTC view of shifted IST timestamp: 0=Sun, 1=Mon, ..., 6=Sat
  const dow = nowIst.getUTCDay();
  const daysSinceMonday = dow === 0 ? 6 : dow - 1;

  // Start of current IST week (Monday 00:00 IST converted back to UTC)
  const currentWeekMonIstAsUtc = Date.UTC(
    nowIst.getUTCFullYear(),
    nowIst.getUTCMonth(),
    nowIst.getUTCDate() - daysSinceMonday,
    0,
    0,
    0,
    0
  );
  const currentWeekStartUtc = currentWeekMonIstAsUtc - IST_OFFSET_MS;
  const prevWeekStartUtc = new Date(currentWeekStartUtc - 7 * 24 * 60 * 60 * 1000);
  const prevWeekEndUtc = new Date(currentWeekStartUtc - 1);

  // ISO week number on Monday of previous week (IST perspective)
  const mondayIst = new Date(prevWeekStartUtc.getTime() + IST_OFFSET_MS);
  const jan4 = new Date(Date.UTC(mondayIst.getUTCFullYear(), 0, 4));
  const jan4Dow = jan4.getUTCDay() || 7;
  const firstMon = new Date(jan4.getTime() - (jan4Dow - 1) * 86400000);
  const weekNum = Math.max(1, Math.round((mondayIst.getTime() - firstMon.getTime()) / (7 * 86400000)) + 1);
  const isoWeekKey = `${mondayIst.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`;

  const fmtDate = (d: Date) =>
    new Date(d.getTime() + IST_OFFSET_MS).toLocaleDateString("en-IN", {
      timeZone: "UTC",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  return {
    startUtc: prevWeekStartUtc,
    endUtc: prevWeekEndUtc,
    label: `${fmtDate(prevWeekStartUtc)} – ${fmtDate(prevWeekEndUtc)}`,
    isoWeekKey,
  };
}

export async function getBuilderWeeklyPreferences(companyId: string): Promise<WeeklyReportPreferences> {
  const val = await getCompanySettingJson<Partial<WeeklyReportPreferences> | null>(
    companyId,
    "WEEKLY_REPORT_PREFS",
    null
  );

  if (!val || typeof val !== "object") {
    return { ...DEFAULT_WEEKLY_PREFS };
  }

  return {
    ...DEFAULT_WEEKLY_PREFS,
    ...val,
  };
}

export async function updateBuilderWeeklyPreferences(
  companyId: string,
  input: Partial<WeeklyReportPreferences> & { excluded_emails?: string[] }
) {
  const current = await getBuilderWeeklyPreferences(companyId);
  const next: WeeklyReportPreferences = {
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : current.enabled,
    schedule_label: DEFAULT_WEEKLY_PREFS.schedule_label,
    weekday: 1,
    hour_ist: 9,
  };

  await setCompanySettingJson(
    companyId,
    "WEEKLY_REPORT_PREFS",
    next,
    "Automated weekly executive report preferences"
  );

  if (Array.isArray(input.excluded_emails)) {
    const cleaned = Array.from(
      new Set(
        input.excluded_emails
          .map((e) => String(e).trim().toLowerCase())
          .filter((e) => e.includes("@"))
      )
    );
    await setCompanySettingJson(companyId, "EXCLUDED_EMAILS", cleaned, "Organization email exclusions");
  }

  return next;
}

export interface BuilderWeeklySnapshot {
  companyId: string;
  companyName: string;
  builderName: string;
  weekLabel: string;
  isoWeekKey: string;
  projects: {
    activeCount: number;
    completedCount: number;
    totalCount: number;
    topActive: { id: string; name: string; status: string; progressPct: number; budget: number; spent: number }[];
  };
  milestones: {
    completedInWeekCount: number;
    pendingCount: number;
    overdueCount: number;
  };
  finance: {
    weeklyExpenseTotal: number;
    weeklyExpenseCount: number;
    overallProjectExpenseTotal: number;
    pendingExpenseApprovals: number;
    outstandingPaymentsAmount: number;
    outstandingPaymentsCount: number;
  };
  procurement: {
    weeklyPoCount: number;
    weeklyPoAmount: number;
    stockInQty: number;
    stockOutQty: number;
    lowStockCount: number;
  };
  workforce: {
    activeEmployeesCount: number;
    activeWorkersCount: number;
    weeklyHrmPresentCount: number;
    weeklySitePresentCount: number;
  };
  alerts: string[];
}

/**
 * Aggregates exclusively database-verified records belonging strictly to the given organization.
 */
export async function buildBuilderWeeklyReportSnapshot(
  companyId: string,
  builderName: string,
  week: WeekWindow = getPreviousCompletedWeekIst()
): Promise<BuilderWeeklySnapshot> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true },
  });

  const projects = await prisma.project.findMany({
    where: { company_id: companyId },
    include: {
      milestones: { select: { id: true, name: true, status: true, target_date: true, updated_at: true, actual_date: true } },
      expenses: { select: { id: true, amount: true, status: true, date: true } },
    },
  });

  const projectIds = projects.map((p) => p.id);
  const sites = projectIds.length
    ? await prisma.site.findMany({ where: { project_id: { in: projectIds } }, select: { id: true } })
    : [];
  const siteIds = sites.map((s) => s.id);

  // Execute in small batches to avoid exhausting Supabase pooler connections
  const [weeklyOrgExpenses, overallOrgExpensesAgg, pendingExpensesCount] = await Promise.all([
    prisma.expense.findMany({
      where: {
        OR: [{ company_id: companyId }, ...(projectIds.length ? [{ project_id: { in: projectIds } }] : [])],
        date: { gte: week.startUtc, lte: week.endUtc },
      },
      select: { amount: true },
    }),
    prisma.expense.aggregate({
      where: {
        OR: [{ company_id: companyId }, ...(projectIds.length ? [{ project_id: { in: projectIds } }] : [])],
      },
      _sum: { amount: true },
    }),
    prisma.expense.count({
      where: {
        OR: [{ company_id: companyId }, ...(projectIds.length ? [{ project_id: { in: projectIds } }] : [])],
        status: "PENDING",
      },
    }),
  ]);

  const [openDues, weeklyPOs, weeklyInvTxns, lowStockItems] = await Promise.all([
    prisma.financeDue.findMany({
      where: { company_id: companyId, status: { not: "PAID" } },
      select: { remaining_amount: true },
    }),
    prisma.purchaseOrder.findMany({
      where: {
        ...(projectIds.length ? { project_id: { in: projectIds } } : { project_id: "__NONE__" }),
        created_at: { gte: week.startUtc, lte: week.endUtc },
      },
      select: { total_amount: true },
    }),
    siteIds.length
      ? prisma.inventoryTransaction.findMany({
          where: {
            item: { site_id: { in: siteIds } },
            created_at: { gte: week.startUtc, lte: week.endUtc },
          },
          select: { type: true, quantity: true },
        })
      : Promise.resolve([]),
    prisma.inventoryItem.findMany({
      where: { company_id: companyId },
      select: { quantity: true, min_quantity: true },
    }),
  ]);

  const [activeHrmCount, activeWorkerCount, weeklyHrmAttPresent] = await Promise.all([
    prisma.hrmEmployee.count({ where: { company_id: companyId, status: "ACTIVE" } }),
    siteIds.length
      ? prisma.worker.count({ where: { site_id: { in: siteIds }, status: "ACTIVE" } })
      : Promise.resolve(0),
    prisma.hrmAttendance.count({
      where: {
        company_id: companyId,
        date: { gte: week.startUtc, lte: week.endUtc },
        status: "PRESENT",
      },
    }),
  ]);

  const [weeklyWorkerAttPresent, pendingLeavesCount, pendingMaterialReqCount] = await Promise.all([
    siteIds.length
      ? prisma.workerAttendance.count({
          where: {
            site_id: { in: siteIds },
            date: { gte: week.startUtc, lte: week.endUtc },
            status: "PRESENT",
          },
        })
      : Promise.resolve(0),
    prisma.hrmLeave.count({ where: { company_id: companyId, status: "PENDING" } }),
    siteIds.length
      ? prisma.materialRequest.count({
          where: { site_id: { in: siteIds }, status: { in: ["SUBMITTED", "DRAFT"] } },
        })
      : Promise.resolve(0),
  ]);

  let completedInWeek = 0;
  let pendingMilestones = 0;
  let overdueMilestones = 0;
  const now = new Date();

  const topActive = projects
    .filter((p) => p.status !== "COMPLETED" && p.status !== "CANCELLED")
    .slice(0, 6)
    .map((p) => {
      const mTotal = p.milestones.length;
      const mDone = p.milestones.filter((m) => m.status === "COMPLETED").length;
      const prog = p.progress_percentage || (mTotal > 0 ? Math.round((mDone / mTotal) * 100) : 0);
      const spent = p.expenses.reduce((s, e) => s + e.amount, 0);
      return {
        id: p.id,
        name: p.name,
        status: p.status,
        progressPct: prog,
        budget: p.budget || 0,
        spent,
      };
    });

  for (const proj of projects) {
    for (const m of proj.milestones) {
      if (m.status === "COMPLETED") {
        const doneAt = m.actual_date || m.updated_at;
        if (doneAt >= week.startUtc && doneAt <= week.endUtc) {
          completedInWeek++;
        }
      } else {
        pendingMilestones++;
        if (m.target_date < now) overdueMilestones++;
      }
    }
  }

  const lowStockCount = lowStockItems.filter((i) => i.quantity <= i.min_quantity).length;
  const stockInQty = weeklyInvTxns.filter((t) => t.type === "IN").reduce((s, t) => s + t.quantity, 0);
  const stockOutQty = weeklyInvTxns.filter((t) => t.type === "OUT").reduce((s, t) => s + t.quantity, 0);

  const alerts: string[] = [];
  if (overdueMilestones > 0) alerts.push(`${overdueMilestones} project milestone(s) are overdue.`);
  if (pendingExpensesCount > 0) alerts.push(`${pendingExpensesCount} site expense entry/entries pending approval.`);
  if (openDues.length > 0) alerts.push(`${openDues.length} outstanding payment due(s) require attention.`);
  if (lowStockCount > 0) alerts.push(`${lowStockCount} inventory material item(s) below minimum stock threshold.`);
  if (pendingLeavesCount > 0) alerts.push(`${pendingLeavesCount} HRM leave request(s) awaiting decision.`);
  if (pendingMaterialReqCount > 0) alerts.push(`${pendingMaterialReqCount} material request(s) pending action.`);

  return {
    companyId,
    companyName: company?.name || "Your Organization",
    builderName,
    weekLabel: week.label,
    isoWeekKey: week.isoWeekKey,
    projects: {
      activeCount: projects.filter((p) => p.status !== "COMPLETED" && p.status !== "CANCELLED").length,
      completedCount: projects.filter((p) => p.status === "COMPLETED").length,
      totalCount: projects.length,
      topActive,
    },
    milestones: {
      completedInWeekCount: completedInWeek,
      pendingCount: pendingMilestones,
      overdueCount: overdueMilestones,
    },
    finance: {
      weeklyExpenseTotal: weeklyOrgExpenses.reduce((s, e) => s + e.amount, 0),
      weeklyExpenseCount: weeklyOrgExpenses.length,
      overallProjectExpenseTotal: overallOrgExpensesAgg._sum.amount || 0,
      pendingExpenseApprovals: pendingExpensesCount,
      outstandingPaymentsAmount: openDues.reduce((s, d) => s + d.remaining_amount, 0),
      outstandingPaymentsCount: openDues.length,
    },
    procurement: {
      weeklyPoCount: weeklyPOs.length,
      weeklyPoAmount: weeklyPOs.reduce((s, p) => s + p.total_amount, 0),
      stockInQty,
      stockOutQty,
      lowStockCount,
    },
    workforce: {
      activeEmployeesCount: activeHrmCount,
      activeWorkersCount: activeWorkerCount,
      weeklyHrmPresentCount: weeklyHrmAttPresent,
      weeklySitePresentCount: weeklyWorkerAttPresent,
    },
    alerts,
  };
}

const fmtInr = (n: number) => `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function renderWeeklyReportHtml(s: BuilderWeeklySnapshot): string {
  const projectRows =
    s.projects.topActive.length > 0
      ? s.projects.topActive
          .map(
            (p) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${p.name}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#475569;">${p.status}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${p.progressPct}%</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtInr(p.spent)}</td>
          </tr>`
          )
          .join("")
      : `<tr><td colspan="4" style="padding:12px;text-align:center;color:#64748b;">No active projects recorded.</td></tr>`;

  const alertHtml =
    s.alerts.length > 0
      ? `<ul style="margin:8px 0 0 0;padding-left:18px;color:#7f1d1d;font-size:13px;">${s.alerts
          .map((a) => `<li style="margin-bottom:4px;">${a}</li>`)
          .join("")}</ul>`
      : `<p style="margin:6px 0 0 0;font-size:13px;color:#065f46;">All monitored operations are on schedule with no urgent alerts.</p>`;

  return `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
      <div style="background:#0f172a;color:#ffffff;padding:20px 24px;">
        <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#94a3b8;">Weekly Executive Digest · ${s.isoWeekKey}</p>
        <h1 style="margin:4px 0 0 0;font-size:20px;">${s.companyName}</h1>
        <p style="margin:4px 0 0 0;font-size:12px;color:#cbd5e1;">Reporting Period: ${s.weekLabel}</p>
      </div>

      <div style="padding:20px 24px;">
        <p style="margin:0 0 16px 0;font-size:14px;color:#334155;">Hello <strong>${s.builderName}</strong>, here is your verified organization operations summary from database records for the completed week:</p>

        <table style="width:100%;border-collapse:collapse;margin-bottom:18px;">
          <tr>
            <td style="width:50%;padding:8px;border:1px solid #e2e8f0;background:#f8fafc;">
              <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Weekly Expenses</div>
              <div style="font-size:18px;font-weight:bold;color:#0f172a;margin-top:2px;">${fmtInr(s.finance.weeklyExpenseTotal)}</div>
              <div style="font-size:11px;color:#64748b;">${s.finance.weeklyExpenseCount} logged entries</div>
            </td>
            <td style="width:50%;padding:8px;border:1px solid #e2e8f0;background:#f8fafc;">
              <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Outstanding Dues</div>
              <div style="font-size:18px;font-weight:bold;color:#b45309;margin-top:2px;">${fmtInr(s.finance.outstandingPaymentsAmount)}</div>
              <div style="font-size:11px;color:#64748b;">${s.finance.outstandingPaymentsCount} unpaid items</div>
            </td>
          </tr>
          <tr>
            <td style="width:50%;padding:8px;border:1px solid #e2e8f0;background:#f8fafc;">
              <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Overall Expenditure</div>
              <div style="font-size:18px;font-weight:bold;color:#0f172a;margin-top:2px;">${fmtInr(s.finance.overallProjectExpenseTotal)}</div>
              <div style="font-size:11px;color:#64748b;">Across ${s.projects.totalCount} projects</div>
            </td>
            <td style="width:50%;padding:8px;border:1px solid #e2e8f0;background:#f8fafc;">
              <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Milestones</div>
              <div style="font-size:18px;font-weight:bold;color:#15803d;margin-top:2px;">${s.milestones.completedInWeekCount} Completed</div>
              <div style="font-size:11px;color:#64748b;">${s.milestones.pendingCount} pending (${s.milestones.overdueCount} overdue)</div>
            </td>
          </tr>
        </table>

        <h3 style="margin:0 0 8px 0;font-size:13px;text-transform:uppercase;color:#475569;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">Active Projects Overview (${s.projects.activeCount} Active)</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:18px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;color:#475569;">
              <th style="padding:7px 10px;">Project</th>
              <th style="padding:7px 10px;">Status</th>
              <th style="padding:7px 10px;text-align:right;">Progress</th>
              <th style="padding:7px 10px;text-align:right;">Recorded Spend</th>
            </tr>
          </thead>
          <tbody>${projectRows}</tbody>
        </table>

        <table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-size:12px;">
          <tr>
            <td style="width:50%;padding:10px;border:1px solid #e2e8f0;vertical-align:top;">
              <strong style="color:#0f172a;">Procurement &amp; Materials</strong><br/>
              Weekly POs: <strong>${s.procurement.weeklyPoCount}</strong> (${fmtInr(s.procurement.weeklyPoAmount)})<br/>
              Stock In: <strong>${s.procurement.stockInQty}</strong> · Out: <strong>${s.procurement.stockOutQty}</strong><br/>
              Low-Stock Alerts: <strong>${s.procurement.lowStockCount}</strong>
            </td>
            <td style="width:50%;padding:10px;border:1px solid #e2e8f0;vertical-align:top;">
              <strong style="color:#0f172a;">Workforce &amp; Attendance</strong><br/>
              Active HRM Staff: <strong>${s.workforce.activeEmployeesCount}</strong><br/>
              Active Site Workers: <strong>${s.workforce.activeWorkersCount}</strong><br/>
              Weekly Present Logs: <strong>${s.workforce.weeklyHrmPresentCount + s.workforce.weeklySitePresentCount}</strong>
            </td>
          </tr>
        </table>

        <div style="padding:12px 14px;border-radius:8px;border:1px solid ${s.alerts.length > 0 ? "#fecaca" : "#bbf7d0"};background:${s.alerts.length > 0 ? "#fef2f2" : "#f0fdf4"};">
          <strong style="font-size:12px;color:${s.alerts.length > 0 ? "#991b1b" : "#166534"};">Pending Activities &amp; Alerts</strong>
          ${alertHtml}
        </div>
      </div>

      <div style="background:#f1f5f9;padding:12px 24px;font-size:11px;color:#64748b;text-align:center;">
        Automated Weekly Builder Report · You can manage preferences in Settings -> Weekly Reports.
      </div>
    </div>
  </div>`;
}

export interface WeeklyBatchResult {
  weekKey: string;
  weekLabel: string;
  processed: number;
  sent: number;
  skippedIdempotent: number;
  excluded: number;
  disabled: number;
  failed: number;
  details: { companyId: string; email: string; status: string; reason?: string }[];
}

/**
 * Finds all eligible active BUILDER accounts, computes strictly isolated org reports,
 * enforces central email exclusion & per-week idempotency, and handles failures per recipient.
 */
export async function runWeeklyBuilderReportsBatch(options?: {
  referenceDate?: Date;
  transportOverride?: EmailDispatchOptions["transportOverride"];
  forceCompanyId?: string;
}): Promise<WeeklyBatchResult> {
  const week = getPreviousCompletedWeekIst(options?.referenceDate || new Date());

  const builders = await prisma.user.findMany({
    where: {
      role: "BUILDER",
      is_active: true,
      email: { not: null },
      company_id: options?.forceCompanyId ? options.forceCompanyId : { not: null },
    },
    select: {
      id: true,
      name: true,
      email: true,
      company_id: true,
      memberships: { select: { company_id: true, status: true } },
    },
  });

  const result: WeeklyBatchResult = {
    weekKey: week.isoWeekKey,
    weekLabel: week.label,
    processed: 0,
    sent: 0,
    skippedIdempotent: 0,
    excluded: 0,
    disabled: 0,
    failed: 0,
    details: [],
  };

  for (const builder of builders) {
    const email = (builder.email || "").trim().toLowerCase();
    const companyId = builder.company_id;
    if (!companyId || !email.includes("@")) continue;

    // Ensure company membership is not explicitly suspended
    const membership = builder.memberships.find((m) => m.company_id === companyId);
    if (membership && membership.status !== "ACTIVE") continue;

    result.processed++;

    try {
      if (!(await getCompanySubscription(companyId))?.is_active) continue;
      const prefs = await getBuilderWeeklyPreferences(companyId);
      if (!prefs.enabled) {
        result.disabled++;
        result.details.push({ companyId, email, status: "DISABLED", reason: "Weekly reports disabled by builder" });
        continue;
      }

      const excl = await mailerService.isEmailExcluded(email, companyId);
      const idempotencyKey = `weekly_builder_report:${companyId}:${builder.id}:${week.isoWeekKey}`;

      if (excl.excluded) {
        await mailerService.dispatchEmail({
          to: email,
          subject: `Weekly Business Digest (${week.isoWeekKey})`,
          html: "",
          emailType: "WEEKLY_BUILDER_REPORT",
          companyId,
          recipientUserId: builder.id,
          idempotencyKey,
          referenceType: "COMPANY",
          referenceId: companyId,
          transportOverride: options?.transportOverride,
        });
        result.excluded++;
        result.details.push({ companyId, email, status: "EXCLUDED", reason: excl.reason });
        continue;
      }

      const snapshot = await buildBuilderWeeklyReportSnapshot(companyId, builder.name, week);
      const html = renderWeeklyReportHtml(snapshot);

      const dispatchRes = await mailerService.dispatchEmail({
        to: email,
        subject: `${snapshot.companyName} — Weekly Report (${snapshot.weekLabel})`,
        fromName: "Apniestate Executive Reports",
        html,
        emailType: "WEEKLY_BUILDER_REPORT",
        companyId,
        recipientUserId: builder.id,
        idempotencyKey,
        referenceType: "COMPANY",
        referenceId: companyId,
        metadata: {
          weekKey: week.isoWeekKey,
          weeklyExpenseTotal: snapshot.finance.weeklyExpenseTotal,
          activeProjects: snapshot.projects.activeCount,
        },
        transportOverride: options?.transportOverride,
      });

      if (dispatchRes.status === "SKIPPED") {
        result.skippedIdempotent++;
      } else if (dispatchRes.ok) {
        result.sent++;
      } else if (dispatchRes.status === "EXCLUDED") {
        result.excluded++;
      } else {
        result.failed++;
      }

      result.details.push({
        companyId,
        email,
        status: dispatchRes.status,
        reason: dispatchRes.error,
      });
    } catch (err: any) {
      // Isolated failure — never abort other builders
      result.failed++;
      result.details.push({
        companyId,
        email,
        status: "FAILED",
        reason: err?.message || "Unexpected weekly report failure",
      });
    }
  }

  return result;
}
