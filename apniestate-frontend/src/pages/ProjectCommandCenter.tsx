import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProject } from '@/context/ProjectContext';
import { apiClient } from '@/api/client';
import SmartProjectHealth from '@/components/dashboard/SmartProjectHealth';
import QuickQuotationEstimator from '@/components/dashboard/QuickQuotationEstimator';
import {
  Users, IndianRupee, Package, CloudSun,
  ChevronRight, Calendar, TrendingUp, ShoppingCart, Wallet, HardHat,
  AlertTriangle, Clock, CheckCircle2, ArrowUpRight, ChevronDown, ChevronUp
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
  const navigate = useNavigate();
  const [data, setData] = useState<ProjectSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [showVariance, setShowVariance] = useState(false);

  useEffect(() => {
    if (!activeProjectId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    apiClient.get<ProjectSummary>(`/project-summary?project_id=${activeProjectId}`)
      .then(res => {
        if (res.data) setData(res.data);
      })
      .catch(err => console.error('Failed to load project summary', err))
      .finally(() => setLoading(false));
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

  const budgetNum = project?.budget || 0;
  const actualSpendNum = project?.actual_cost || 0;
  const remainingBudget = intel?.remainingBudget ?? Math.max(0, budgetNum - actualSpendNum);
  const todayLabourCost = intel?.todayLabourCost ?? (summary?.labourCost || 0);
  const paymentExposure = intel?.pendingPaymentExposure ?? (summary?.pendingVendorPaymentAmount || 0);
  const budgetUtilizationPct = budgetNum > 0 ? Math.min(100, Math.round((actualSpendNum / budgetNum) * 100)) : 0;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5 animate-in fade-in duration-300">
      {/* Hero Overview Banner (Clickable Shortcut to Timeline) */}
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
              <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-bold">
                Budget: {budgetUtilizationPct}% used
              </span>
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-3xl font-extrabold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
                {project?.progress_percentage || 0}%
              </span>
              <span className="text-xs text-blue-200">
                {fmt(project?.actual_cost)} / {fmt(project?.budget)}
              </span>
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

      {/* Info + Shortcut KPI Row */}
      <div data-tour="erp-kpis" className="grid grid-cols-3 gap-3">
        {[
          {
            icon: <Users size={18} className="text-[#2648E7]" />,
            val: `${summary?.labourCount || 0}`,
            label: "Workers Today",
            bg: "bg-[#2648E7]/8",
            shortcut: "Labour",
            link: "/operations?tab=labour",
          },
          {
            icon: <IndianRupee size={18} className="text-red-500" />,
            val: fmt(summary?.todayExpense),
            label: "Today's Spend",
            bg: "bg-red-50",
            shortcut: "Finance",
            link: "/finance",
          },
          {
            icon: <Package size={18} className="text-amber-600" />,
            val: `${summary?.pendingMaterialRequests || 0}`,
            label: "Pending Materials",
            bg: "bg-amber-50",
            shortcut: "Materials",
            link: "/purchase?tab=materials",
          },
        ].map((s, i) => (
          <Card
            key={i}
            onClick={() => navigate(s.link)}
            className="p-3.5 text-center group flex flex-col justify-between"
          >
            <div>
              <div className={`size-8 rounded-xl ${s.bg} flex items-center justify-center mx-auto mb-1.5 transition-transform group-hover:scale-105`}>
                {s.icon}
              </div>
              <p className="text-lg sm:text-xl font-bold text-foreground leading-tight">{s.val}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{s.label}</p>
            </div>
            <div className="pt-2 mt-1 border-t border-border/50 flex items-center justify-center gap-1 text-[10px] font-bold text-[#2648E7] opacity-80 group-hover:opacity-100">
              <span>{s.shortcut}</span>
              <ChevronRight size={11} className="transition-transform group-hover:translate-x-0.5" />
            </div>
          </Card>
        ))}
      </div>

      {/* Practical Project Intelligence: Info + Shortcut Cards */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <SectionLabel className="mb-0">Budget & Cost Exposure</SectionLabel>
          <button
            onClick={() => navigate('/project-intelligence?tab=intelligence')}
            className="text-xs font-semibold text-[#2648E7] hover:text-[#1e3bbd] hover:underline flex items-center gap-1 transition-colors"
          >
            <span>Full Analysis</span>
            <ChevronRight size={13} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Card
            onClick={() => navigate('/finance?tab=budgets')}
            className="p-3.5 flex flex-col justify-between group"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Remaining</span>
              <span className="size-5 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-[10px]">₹</span>
            </div>
            <p className="text-base sm:text-lg font-bold text-foreground truncate">{fmt(remainingBudget)}</p>
            <div className="flex items-center justify-between mt-0.5">
              <p className="text-[10px] text-muted-foreground">Budget Balance</p>
              <span className="text-[10px] font-bold text-[#2648E7] opacity-0 group-hover:opacity-100 transition-opacity">Budgets →</span>
            </div>
          </Card>

          <Card
            onClick={() => navigate('/operations?tab=labour')}
            className="p-3.5 flex flex-col justify-between group"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Labour Cost</span>
              <span className="size-5 rounded-md bg-purple-50 text-purple-600 flex items-center justify-center">
                <Users size={10} />
              </span>
            </div>
            <p className="text-base sm:text-lg font-bold text-foreground truncate">{fmt(todayLabourCost)}</p>
            <div className="flex items-center justify-between mt-0.5">
              <p className="text-[10px] text-muted-foreground">Today's Wages</p>
              <span className="text-[10px] font-bold text-[#2648E7] opacity-0 group-hover:opacity-100 transition-opacity">Labour →</span>
            </div>
          </Card>

          <Card
            onClick={() => navigate('/finance?tab=invoices')}
            className="p-3.5 flex flex-col justify-between group"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Payments Due</span>
              <span className="size-5 rounded-md bg-red-50 text-red-600 flex items-center justify-center">
                <IndianRupee size={10} />
              </span>
            </div>
            <p className="text-base sm:text-lg font-bold text-foreground truncate">{fmt(paymentExposure)}</p>
            <div className="flex items-center justify-between mt-0.5">
              <p className="text-[10px] text-muted-foreground truncate">{intel?.pendingPaymentCount || summary?.pendingVendorPayments || 0} Bills</p>
              <span className="text-[10px] font-bold text-[#2648E7] opacity-0 group-hover:opacity-100 transition-opacity">Invoices →</span>
            </div>
          </Card>
        </div>

        {/* Real Warnings: Low stock / Delay */}
        {((Number(intel?.lowStockCount) > 0) || (Number(intel?.procurementDelayCount) > 0) || (Number(intel?.overdueMilestoneCount) > 0)) ? (
          <div className="mt-2.5 space-y-2">
            {(Number(intel?.lowStockCount) > 0) && (
              <div 
                onClick={() => navigate('/purchase?tab=materials')}
                className="cursor-pointer bg-amber-50/90 hover:bg-amber-100 border border-amber-200 rounded-xl p-2.5 sm:p-3 flex items-center justify-between transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="size-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <AlertTriangle size={14} />
                  </span>
                  <div className="truncate">
                    <p className="text-xs font-bold text-amber-900 truncate">
                      Low Stock: {intel?.lowStockItems?.[0]?.name ? `${intel.lowStockItems[0].name} (${intel.lowStockItems[0].quantity} ${intel.lowStockItems[0].unit} left)` : `${intel?.lowStockCount} items below threshold`}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0 ml-2">
                  Inventory <ChevronRight size={12} />
                </span>
              </div>
            )}

            {(Number(intel?.procurementDelayCount) > 0) && (
              <div 
                onClick={() => navigate('/purchase?tab=materials')}
                className="cursor-pointer bg-red-50/90 hover:bg-red-100 border border-red-200 rounded-xl p-2.5 sm:p-3 flex items-center justify-between transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="size-7 rounded-lg bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                    <Clock size={14} />
                  </span>
                  <div className="truncate">
                    <p className="text-xs font-bold text-red-900 truncate">
                      Procurement Delay ({intel?.procurementDelayCount} orders past due)
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-red-800 bg-red-100/80 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0 ml-2">
                  Orders <ChevronRight size={12} />
                </span>
              </div>
            )}

            {(Number(intel?.overdueMilestoneCount) > 0) && (
              <div 
                onClick={() => navigate('/progress?tab=timeline')}
                className="cursor-pointer bg-rose-50/90 hover:bg-rose-100 border border-rose-200 rounded-xl p-2.5 sm:p-3 flex items-center justify-between transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="size-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                    <Calendar size={14} />
                  </span>
                  <div className="truncate">
                    <p className="text-xs font-bold text-rose-900 truncate">
                      Milestone Delay: {intel?.overdueMilestones?.[0]?.name || `${intel?.overdueMilestoneCount} overdue`}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-rose-800 bg-rose-100/80 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0 ml-2">
                  Timeline <ChevronRight size={12} />
                </span>
              </div>
            )}
          </div>
        ) : null}

        {/* Material Usage Variance (Collapsible for Clean Compact View) */}
        {intel?.materialVariances && intel.materialVariances.length > 0 && (
          <Card className="mt-2.5 p-3.5">
            <div className="flex items-center justify-between">
              <div
                onClick={() => setShowVariance(!showVariance)}
                className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-foreground hover:text-[#2648E7] transition-colors"
              >
                <span>Material Planned vs Actual</span>
                <span className="text-[10px] text-muted-foreground font-semibold">({intel.materialVariances.length})</span>
                {showVariance ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </div>
              <button 
                onClick={() => navigate('/purchase?tab=materials')}
                className="text-[11px] font-bold text-[#2648E7] hover:underline flex items-center gap-0.5"
              >
                <span>Materials</span>
                <ChevronRight size={12} />
              </button>
            </div>
            {showVariance && (
              <div className="space-y-2 mt-3 pt-2.5 border-t border-border/60">
                {intel.materialVariances.slice(0, 4).map((item) => (
                  <div key={item.id} className="text-xs">
                    <div className="flex justify-between font-medium text-foreground mb-0.5">
                      <span className="truncate pr-2">{item.name}</span>
                      <span className="shrink-0 text-muted-foreground text-[11px]">
                        {item.used} / {item.planned} {item.unit} ({item.percentUsed}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all ${item.percentUsed > 90 ? 'bg-red-500' : item.percentUsed > 70 ? 'bg-amber-500' : 'bg-[#2648E7]'}`}
                        style={{ width: `${Math.min(100, item.percentUsed)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>

      {/* Smart Cross-Functional Project Health Index */}
      <SmartProjectHealth data={data} initiallyExpanded={false} />

      {/* Needs Attention (Streamlined Action Shortcuts) */}
      <div>
        <SectionLabel>Needs Attention</SectionLabel>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {[
            { color: "#f59e0b", icon: <Package size={16} className="text-amber-500" />, title: `${summary?.pendingMaterialRequests || 0} Material Entries`, action: "Review", link: "/purchase?tab=materials" },
            { color: "#ef4444", icon: <IndianRupee size={16} className="text-red-500" />, title: `${summary?.pendingVendorPayments || 0} Vendor Payments Due`, action: "Pay", link: "/finance?tab=invoices" },
            { color: "#6366f1", icon: <Users size={16} className="text-indigo-500" />, title: "Attendance Pending", action: "Log", link: "/operations?tab=labour" },
          ].map((a) => (
            <button
              key={a.title}
              onClick={() => navigate(a.link)}
              className="group w-full bg-white rounded-xl px-3.5 py-3 border-l-4 flex items-center gap-3 shadow-2xs hover:shadow-md transition-all text-left cursor-pointer"
              style={{ borderLeftColor: a.color }}
            >
              <span className="shrink-0">{a.icon}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-foreground truncate">{a.title}</p>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-muted group-hover:bg-[#2648E7] group-hover:text-white transition-colors shrink-0">
                {a.action} →
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Quick Actions */}
      <div data-tour="erp-quick-actions">
        <SectionLabel>Quick Actions</SectionLabel>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
          {[
            { icon: <IndianRupee size={18} />, label: "Add Expense", style: { backgroundColor: "#2648E7" }, textClass: "text-white", link: "/finance?create=true" },
            { icon: <Package size={18} />, label: "Materials", bg: "bg-amber-50", textClass: "text-amber-700", link: "/purchase?tab=materials" },
            { icon: <Users size={18} />, label: "Attendance", bg: "bg-purple-50", textClass: "text-purple-700", link: "/operations?tab=labour" },
            { icon: <TrendingUp size={18} />, label: "Daily Progress", bg: "bg-emerald-50", textClass: "text-emerald-700", link: "/progress?tab=timeline" },
            { icon: <ShoppingCart size={18} />, label: "Quotations", bg: "bg-orange-50", textClass: "text-orange-700", link: "/purchase?tab=quotations" },
            { icon: <Wallet size={18} />, label: "Finance", bg: "bg-rose-50", textClass: "text-rose-700", link: "/finance" },
          ].map(({ icon, label, style, bg, textClass, link }) => (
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

      {/* Next Milestone & Site Command (Info + Direct Shortcut Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Next Milestone */}
        <div>
          <SectionLabel>Next Milestone</SectionLabel>
          {progress?.nextMilestone ? (
            <Card
              onClick={() => navigate('/progress?tab=timeline')}
              className="p-3.5 flex items-center gap-3.5 h-[calc(100%-24px)] group"
            >
              <div className="size-10 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: "#FCC300" }}>
                <Calendar size={18} className="text-gray-900" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm text-foreground truncate group-hover:text-[#2648E7] transition-colors">
                  {progress.nextMilestone.name}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  Due: {new Date(progress.nextMilestone.targetDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md inline-block">
                  {Math.max(0, Math.ceil((new Date(progress.nextMilestone.targetDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))}d left
                </span>
              </div>
            </Card>
          ) : (
            <Card
              onClick={() => navigate('/progress?tab=timeline')}
              className="p-3.5 flex items-center gap-3.5 h-[calc(100%-24px)] group"
            >
              <div className="size-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 size={18} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm text-foreground">All Milestones Completed</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Schedule is on track</p>
              </div>
              <ChevronRight size={14} className="text-muted-foreground group-hover:text-[#2648E7]" />
            </Card>
          )}
        </div>

        {/* Supervisor */}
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

      {/* Compact Dashboard Quotation Estimator (role-gated internally) */}
      <QuickQuotationEstimator />
    </div>
  );
}
