import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProject } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import { canViewCriticalFinance } from '@/utils/rbac';
import { apiClient } from '@/api/client';
import SmartProjectHealth from '@/components/dashboard/SmartProjectHealth';
import QuickQuotationEstimator from '@/components/dashboard/QuickQuotationEstimator';
import {
  Users, IndianRupee, Package, CloudSun,
  ChevronRight, Calendar, Wallet, HardHat,
  AlertTriangle, CheckCircle2, FileText, BookOpen, MapPin, FileBarChart
} from 'lucide-react';

interface ProjectIntelligence {
  budget: number;
  actualSpend: number;
  remainingBudget: number;
  todayLabourCost: number;
  pendingPaymentExposure: number;
  pendingPaymentCount: number;
  lowStockCount: number;
  lowStockItems: { name: string; unit: string; quantity: number; minQuantity: number; site: string }[];
  procurementDelayCount: number;
  overdueMilestoneCount: number;
  overdueMilestones: { name: string; targetDate: string }[];
  materialVariances: { id: string; name: string; unit: string; planned: number; used: number; remaining: number; percentUsed: number }[];
}

interface ProjectSummary {
  project: {
    id: string; name: string; status: string; budget: number | null;
    actual_cost: number | null; start_date: string; end_date: string | null;
    progress_percentage: number; manager: string; supervisor: string; sitesCount: number; activeSitesCount: number;
  };
  todaySummary: {
    labourCount: number; labourCost: number; todayExpense: number;
    pendingMaterialRequests: number; pendingVendorPayments: number;
    pendingVendorPaymentAmount?: number;
    materialsReceivedToday: number; equipmentRunning: number;
  };
  projectIntelligence?: ProjectIntelligence;
  alerts: { type: string; message: string; link: string; severity: string }[];
  progress: {
    currentMilestone: { name: string; targetDate: string; status: string } | null;
    completionPercent: number;
    nextMilestone: { name: string; targetDate: string } | null;
    recentDpr: { date: string; summary: string; site: string } | null;
    recentDprs?: {
      id: string;
      date: string;
      summary: string;
      site: string;
      submitter: string;
      status: string;
      reasonsForDelay?: string | null;
    }[];
    supervisorProblems?: {
      id: string;
      source: 'MILESTONE' | 'DPR';
      title: string;
      problemStatement: string | null;
      pendingReason: string | null;
      date: string;
      siteName?: string | null;
      reporterName?: string | null;
      link: string;
    }[];
    totalMilestones: number; completedMilestones: number;
  };
  recentActivity: { id: string; type: string; action: string; description: string; time: string; metadata: any }[];
}

function SectionLabel({ children, className = "mb-3" }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`text-[11px] font-bold text-muted-foreground uppercase tracking-widest ${className}`}>{children}</p>
  );
}

function Card({
  children,
  className = "",
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const isClickable = Boolean(onClick);
  return (
    <div
      onClick={onClick}
      role={isClickable ? "button" : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={isClickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.(); } } : undefined}
      className={`bg-white rounded-2xl shadow-sm border border-border transition-all duration-200 ${
        isClickable
          ? "cursor-pointer hover:border-[#2648E7]/40 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0"
          : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}

function fmt(n: number | null | undefined) {
  if (!n) return '₹0';
  return `₹${n.toLocaleString('en-IN')}`;
}

export default function ProjectCommandCenter() {
  const { activeProject, activeProjectId, loading: projectLoading } = useProject();
  const { user } = useAuth();
  const canSeeFinance = canViewCriticalFinance(user);
  const canViewReports = user?.role !== 'SITE_SUPERVISOR';
  const isWorkspaceAdmin = ['BUILDER', 'ADMIN'].includes(user?.role || '');
  const navigate = useNavigate();
  const [data, setData] = useState<ProjectSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchSummary = (showSpinner = true) => {
    if (!activeProjectId) {
      setData(null);
      setLoading(false);
      return;
    }
    if (showSpinner) setLoading(true);
    apiClient.get<ProjectSummary>(`/project-summary?project_id=${activeProjectId}`, { noCache: true })
      .then(res => {
        if (res.data) setData(res.data);
      })
      .catch(err => console.error('Failed to load project summary', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setData(null);
    fetchSummary(true);
  }, [activeProjectId]);

  useEffect(() => {
    const onRefresh = () => fetchSummary(false);
    window.addEventListener('apni:data-updated', onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      window.removeEventListener('apni:data-updated', onRefresh);
      window.removeEventListener('focus', onRefresh);
    };
  }, [activeProjectId]);

  if (projectLoading || loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="w-8 h-8 rounded-full border-4 border-[#2648E7] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!activeProjectId || !activeProject) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 p-6 text-center">
        <h2 className="text-xl font-bold text-foreground">Select a Project</h2>
        <p className="text-xs text-muted-foreground max-w-xs">
          Choose a project from the switcher above to open your dashboard.
        </p>
      </div>
    );
  }

  const project = data?.project;
  const summary = data?.todaySummary;
  const progress = data?.progress;
  const intel = data?.projectIntelligence;
  const recentDprs = progress?.recentDprs || [];
  const supervisorProblems = progress?.supervisorProblems || [];

  const budgetNum = project?.budget || 0;
  const actualSpendNum = project?.actual_cost || 0;
  const remainingBudget = intel?.remainingBudget ?? Math.max(0, budgetNum - actualSpendNum);
  const todayLabourCost = intel?.todayLabourCost ?? (summary?.labourCost || 0);
  const paymentExposure = intel?.pendingPaymentExposure ?? (summary?.pendingVendorPaymentAmount || 0);
  const pendingBillsCount = intel?.pendingPaymentCount || summary?.pendingVendorPayments || 0;
  const budgetUtilizationPct = budgetNum > 0 ? Math.min(100, Math.round((actualSpendNum / budgetNum) * 100)) : 0;

  const hasLowStock = Number(intel?.lowStockCount) > 0;
  const hasOverdueMilestone = Number(intel?.overdueMilestoneCount) > 0;
  const hasAlerts = hasLowStock || hasOverdueMilestone;

  const kpiCards = canSeeFinance
    ? [
        {
          icon: <Users size={17} className="text-[#2648E7]" />,
          val: `${summary?.labourCount || 0}`,
          label: "Workers Today",
          sub: `Wages: ${fmt(todayLabourCost)}`,
          bg: "bg-[#2648E7]/8",
          link: "/operations?tab=labour",
        },
        {
          icon: <IndianRupee size={17} className="text-rose-600" />,
          val: fmt(summary?.todayExpense),
          label: "Today's Spend",
          sub: "Daily Expense",
          bg: "bg-rose-50",
          link: "/finance",
        },
        {
          icon: <Wallet size={17} className="text-emerald-600" />,
          val: fmt(remainingBudget),
          label: "Budget Left",
          sub: "View Budgets",
          bg: "bg-emerald-50",
          link: "/finance?tab=budgets",
        },
        {
          icon: <FileText size={17} className={paymentExposure > 0 ? "text-amber-600" : "text-slate-600"} />,
          val: fmt(paymentExposure),
          label: "Payments Due",
          sub: `${pendingBillsCount} Pending Bill${pendingBillsCount === 1 ? '' : 's'}`,
          bg: paymentExposure > 0 ? "bg-amber-50" : "bg-slate-100",
          link: "/finance?tab=invoices",
        },
      ]
    : [
        {
          icon: <Users size={17} className="text-[#2648E7]" />,
          val: `${summary?.labourCount || 0}`,
          label: "Workers Today",
          sub: "Site Attendance",
          bg: "bg-[#2648E7]/8",
          link: "/operations?tab=labour",
        },
        {
          icon: <Package size={17} className="text-blue-600" />,
          val: `${summary?.materialsReceivedToday || 0}`,
          label: "Materials Today",
          sub: "Received Stock",
          bg: "bg-blue-50",
          link: "/purchase?tab=materials",
        },
        {
          icon: <Calendar size={17} className="text-emerald-600" />,
          val: `${progress?.completedMilestones || 0}/${progress?.totalMilestones || 0}`,
          label: "Milestones",
          sub: "Timeline",
          bg: "bg-emerald-50",
          link: "/progress?tab=timeline",
        },
        {
          icon: <BookOpen size={17} className={progress?.recentDpr ? "text-emerald-600" : "text-amber-600"} />,
          val: progress?.recentDpr ? "Filed" : "Pending",
          label: "Daily DPR",
          sub: "Site Log",
          bg: progress?.recentDpr ? "bg-emerald-50" : "bg-amber-50",
          link: "/progress?tab=dpr",
        },
      ];

  const quickActions = canSeeFinance
    ? [
        { icon: <IndianRupee size={18} />, label: "Add Expense", style: { backgroundColor: "#2648E7" }, textClass: "text-white", link: "/finance?create=true" },
        { icon: <Package size={18} />, label: "Materials", bg: "bg-amber-50", textClass: "text-amber-700", link: "/purchase?tab=materials" },
        { icon: <BookOpen size={18} />, label: "Daily DPRs", bg: "bg-emerald-50", textClass: "text-emerald-700", link: "/progress?tab=dpr" },
        { icon: <FileText size={18} />, label: "Quotations", bg: "bg-orange-50", textClass: "text-orange-700", link: "/purchase?tab=quotations" },
        ...(canViewReports
          ? [{ icon: <FileBarChart size={18} />, label: "Reports", bg: "bg-purple-50", textClass: "text-purple-700", link: "/reports" }]
          : []),
        ...(isWorkspaceAdmin
          ? [{ icon: <MapPin size={18} />, label: "Site Map", bg: "bg-blue-50", textClass: "text-blue-700", link: "/workforce" }]
          : [{ icon: <Wallet size={18} />, label: "Analysis", bg: "bg-blue-50", textClass: "text-blue-700", link: "/project-intelligence?tab=intelligence" }]),
      ]
    : [
        { icon: <BookOpen size={18} />, label: "Daily DPRs", style: { backgroundColor: "#2648E7" }, textClass: "text-white", link: "/progress?tab=dpr" },
        { icon: <Package size={18} />, label: "Materials", bg: "bg-amber-50", textClass: "text-amber-700", link: "/purchase?tab=materials" },
        { icon: <Users size={18} />, label: "Attendance", bg: "bg-purple-50", textClass: "text-purple-700", link: "/operations?tab=labour" },
        { icon: <IndianRupee size={18} />, label: "Daily Expense", bg: "bg-blue-50", textClass: "text-blue-700", link: "/finance?tab=expenses" },
        ...(user?.role === 'SITE_SUPERVISOR'
          ? [{ icon: <MapPin size={18} />, label: "Site Map", bg: "bg-emerald-50", textClass: "text-emerald-700", link: "/workforce" }]
          : [{ icon: <Calendar size={18} />, label: "Schedule", bg: "bg-emerald-50", textClass: "text-emerald-700", link: "/progress?tab=timeline" }]),
        { icon: <AlertTriangle size={18} />, label: "Report Issue", bg: "bg-rose-50", textClass: "text-rose-700", link: "/employee-reports" },
      ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 pb-24 space-y-5 animate-in fade-in duration-300">
      {/* 1. Hero Overview Banner */}
      <div
        onClick={() => navigate('/progress?tab=timeline')}
        role="button"
        tabIndex={0}
        title="Click to view Project Timeline"
        className="group relative rounded-2xl p-5 text-white cursor-pointer shadow-sm hover:shadow-lg transition-all duration-200 overflow-hidden"
        style={{ backgroundColor: "#2648E7" }}
      >
        <div className="flex items-start justify-between gap-4 mb-3 relative z-10">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-blue-200 font-semibold uppercase tracking-wider">Progress</span>
              {canSeeFinance ? (
                <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-bold">
                  Budget: {budgetUtilizationPct}% used
                </span>
              ) : (
                <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-bold">
                  {project?.activeSitesCount ?? project?.sitesCount ?? 0} Active Sites
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-3xl font-extrabold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
                {project?.progress_percentage || 0}%
              </span>
              {canSeeFinance && (
                <span className="text-xs text-blue-200">
                  {fmt(project?.actual_cost)} / {fmt(project?.budget)}
                </span>
              )}
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="flex items-center gap-1.5 justify-end">
              <CloudSun size={16} />
              <span className="text-lg font-bold">32°C</span>
            </div>
            <p className="text-[11px] text-blue-200 mt-0.5">
              Due: {project?.end_date ? new Date(project.end_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '--'}
            </p>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-white/90 group-hover:text-white group-hover:translate-x-0.5 transition-all mt-1">
              Timeline <ChevronRight size={12} />
            </span>
          </div>
        </div>

        <div className="h-2 rounded-full bg-white/20 overflow-hidden relative z-10">
          <div
            className="h-full rounded-full bg-white transition-all duration-700 ease-out"
            style={{ width: `${project?.progress_percentage || 0}%` }}
          />
        </div>
      </div>

      {/* 2. Unified Snapshot KPIs (Zero Duplicated Metrics) */}
      <div data-tour="erp-kpis" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpiCards.map((s, i) => (
          <Card
            key={i}
            onClick={() => navigate(s.link)}
            className="p-3.5 group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold text-muted-foreground truncate">{s.label}</span>
              <span className={`size-7 rounded-lg ${s.bg} flex items-center justify-center shrink-0 transition-transform group-hover:scale-105`}>
                {s.icon}
              </span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-foreground leading-tight truncate">{s.val}</p>
            <div className="pt-2 mt-1.5 border-t border-border/50 flex items-center justify-between gap-1 text-[10px] font-semibold text-muted-foreground">
              <span className="truncate">{s.sub}</span>
              <ChevronRight size={12} className="text-[#2648E7] shrink-0 transition-transform group-hover:translate-x-0.5" />
            </div>
          </Card>
        ))}
      </div>

      {/* 3. Active Warnings (Only rendered once if issues exist) */}
      {hasAlerts && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {hasLowStock && (
            <div
              onClick={() => navigate('/purchase?tab=materials')}
              className="cursor-pointer bg-amber-50/90 hover:bg-amber-100 border border-amber-200 rounded-xl p-3 flex items-center justify-between transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="size-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <AlertTriangle size={14} />
                </span>
                <p className="text-xs font-bold text-amber-900 truncate">
                  Low Stock ({intel?.lowStockCount}): {intel?.lowStockItems?.[0]?.name ? `${intel.lowStockItems[0].name} (${intel.lowStockItems[0].quantity} ${intel.lowStockItems[0].unit} left)` : 'Items below threshold'}
                </p>
              </div>
              <span className="text-[10px] font-bold text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0 ml-2">
                Restock <ChevronRight size={12} />
              </span>
            </div>
          )}

          {hasOverdueMilestone && (
            <div
              onClick={() => navigate('/progress?tab=timeline')}
              className="cursor-pointer bg-rose-50/90 hover:bg-rose-100 border border-rose-200 rounded-xl p-3 flex items-center justify-between transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="size-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Calendar size={14} />
                </span>
                <p className="text-xs font-bold text-rose-900 truncate">
                  Overdue ({intel?.overdueMilestoneCount}): {intel?.overdueMilestones?.[0]?.name || 'Milestone delayed'}
                </p>
              </div>
              <span className="text-[10px] font-bold text-rose-800 bg-rose-100/80 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0 ml-2">
                Timeline <ChevronRight size={12} />
              </span>
            </div>
          )}
        </div>
      )}

      {/* 4. Project Health Index (Expandable Summary) */}
      <SmartProjectHealth data={data} initiallyExpanded={false} hideFinance={!canSeeFinance} />

      {/* 5. Recent DPRs & Site Command (plus highlighted Supervisor Problems) */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-3">
              <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest">Recent DPRs</p>
              <button
                type="button"
                onClick={() => navigate('/progress?tab=dpr')}
                className="text-[11px] font-bold text-[#2648E7] hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                View all <ChevronRight size={12} />
              </button>
            </div>
            <Card
              onClick={() => navigate('/progress?tab=dpr')}
              className="p-3.5 h-[calc(100%-24px)] group flex flex-col justify-center"
            >
              {recentDprs.length > 0 ? (
                <div className="divide-y divide-border/60">
                  {recentDprs.slice(0, 3).map((dpr) => (
                    <div key={dpr.id} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-bold text-foreground truncate">{dpr.site || 'Site Log'}</span>
                          <span className="text-[10px] text-muted-foreground">
                            · {new Date(dpr.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                          </span>
                          {dpr.reasonsForDelay && (
                            <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                              Problem Noted
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate mt-0.5">{dpr.summary}</p>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md shrink-0">
                        {dpr.submitter}
                      </span>
                    </div>
                  ))}
                </div>
              ) : progress?.recentDpr ? (
                <div className="flex items-center gap-3">
                  <div className="size-10 rounded-xl bg-blue-50 text-[#2648E7] flex items-center justify-center shrink-0">
                    <BookOpen size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm text-foreground truncate group-hover:text-[#2648E7] transition-colors">
                      {progress.recentDpr.site}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">{progress.recentDpr.summary}</p>
                  </div>
                  <ChevronRight size={14} className="text-muted-foreground group-hover:text-[#2648E7] shrink-0" />
                </div>
              ) : (
                <div className="flex items-center gap-3.5">
                  <div className="size-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <BookOpen size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm text-foreground">No DPRs Submitted Yet</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Tap to view or submit daily progress</p>
                  </div>
                  <ChevronRight size={14} className="text-muted-foreground group-hover:text-[#2648E7]" />
                </div>
              )}
            </Card>
          </div>

          <div>
            <SectionLabel>Site Command</SectionLabel>
            <Card
              onClick={() => navigate('/operations?tab=labour')}
              className="p-3.5 flex items-center gap-3 h-[calc(100%-24px)] group"
            >
              <div className="size-10 rounded-full bg-[#2648E7]/10 flex items-center justify-center shrink-0">
                <HardHat size={18} className="text-[#2648E7]" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Site Supervisor / Engineer</p>
                <p className="font-bold text-sm text-foreground truncate group-hover:text-[#2648E7] transition-colors">
                  {project?.supervisor || 'Not Assigned'}
                </p>
              </div>
              <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full font-bold shrink-0">
                On Site →
              </span>
            </Card>
          </div>
        </div>

        {supervisorProblems.length > 0 && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50/75 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="size-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <AlertTriangle size={15} />
                </span>
                <p className="text-xs font-extrabold text-rose-950 uppercase tracking-wider truncate">
                  Supervisor Problems & Delays ({supervisorProblems.length})
                </p>
              </div>
              <span className="text-[10px] font-bold text-rose-700 bg-white border border-rose-200 px-2 py-0.5 rounded-full shrink-0">
                Attention
              </span>
            </div>
            <div className="space-y-2">
              {supervisorProblems.map((prob) => (
                <div
                  key={`${prob.source}-${prob.id}`}
                  onClick={() => navigate(prob.link || '/progress?tab=timeline')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(prob.link || '/progress?tab=timeline'); } }}
                  className="bg-white/95 hover:bg-white rounded-xl border border-rose-200/80 p-3 cursor-pointer transition-all hover:shadow-xs flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {prob.source === 'MILESTONE' ? 'Milestone' : 'DPR'}
                      </span>
                      <span className="text-xs font-bold text-foreground truncate">{prob.title}</span>
                      {prob.reporterName && (
                        <span className="text-[11px] text-muted-foreground">· {prob.reporterName}</span>
                      )}
                      {prob.date && (
                        <span className="text-[10px] text-muted-foreground">
                          · {new Date(prob.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        </span>
                      )}
                    </div>
                    {prob.problemStatement && (
                      <p className="text-xs text-rose-900">
                        <strong className="font-bold">Problem:</strong> {prob.problemStatement}
                      </p>
                    )}
                    {prob.pendingReason && (
                      <p className="text-xs text-amber-900">
                        <strong className="font-bold">Pending Reason:</strong> {prob.pendingReason}
                      </p>
                    )}
                  </div>
                  <ChevronRight size={14} className="text-rose-500 shrink-0 mt-1" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 6. Quick Actions */}
      <div data-tour="erp-quick-actions">
        <SectionLabel>Quick Actions</SectionLabel>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
          {quickActions.map(({ icon, label, style, bg, textClass, link }) => (
            <button
              key={label}
              onClick={() => navigate(link)}
              className={`rounded-xl p-3.5 flex flex-col items-center gap-1.5 border border-transparent shadow-2xs hover:shadow-md transition-all active:scale-95 cursor-pointer ${bg ?? ""} ${textClass}`}
              style={style}
            >
              {icon}
              <p className="text-[11px] font-bold text-center leading-tight">{label}</p>
            </button>
          ))}
        </div>
      </div>

      {/* 7. Compact Dashboard Quotation Estimator (role-gated internally) */}
      <QuickQuotationEstimator />
    </div>
  );
}
