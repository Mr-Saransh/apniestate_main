import React, { useState, useEffect, useMemo, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, X, FileText, IndianRupee, ArrowDownLeft, ArrowUpRight, Wallet, Pencil, Trash2, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { apiClient } from '@/api/client';
import { expensesApi, type Expense } from '@/api/expenses';
import { duesApi, type DuesSummary } from '@/api/dues';
import { useProject } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import { canViewCriticalFinance, isAdminRole } from '@/utils/rbac';
import UploadInvoiceModal from '@/components/finance/UploadInvoiceModal';

interface CashbookEntry {
  id: string;
  amount: number;
  type: 'CREDIT' | 'DEBIT';
  category: string;
  description?: string;
  reference?: string;
  date: string;
  recorderName?: string;
}

interface CashbookData {
  openingBalance: number;
  cashReceived: number;
  cashSpent: number;
  currentBalance: number;
  categoryBreakdown?: Record<string, number>;
  entries: CashbookEntry[];
}

interface FinanceSummary {
  total_budget: number;
  total_spent: number;
  budget_variance: number;
  cash_flow: number;
  cash_in?: number;
  cash_out?: number;
  breakdown?: {
    materials: number;
    labour: number;
    equipment: number;
    directExpenses: number;
  };
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest mb-3">{children}</p>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-white rounded-2xl shadow-sm border border-border ${className}`}>{children}</div>
  );
}

function fmt(n: number) {
  return `₹${n.toLocaleString('en-IN')}`;
}

export default function FinancePage() {
  const { activeProjectId } = useProject();
  const { user } = useAuth();
  const isAdmin = isAdminRole(user);
  const canSeeOverallFinance = canViewCriticalFinance(user);
  const location = useLocation();
  const navigate = useNavigate();

  const [dailyDate, setDailyDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [data, setData] = useState<CashbookData | null>(null);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [duesSummary, setDuesSummary] = useState<DuesSummary | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingCashbookId, setEditingCashbookId] = useState<string | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  
  const [type, setType] = useState<'CREDIT' | 'DEBIT'>('DEBIT');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Materials');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [txFilter, setTxFilter] = useState<'ALL' | 'IN' | 'OUT'>('ALL');

  const shiftDailyDate = (delta: number) => {
    const d = new Date(`${dailyDate}T12:00:00`);
    d.setDate(d.getDate() + delta);
    const nextStr = d.toLocaleDateString('en-CA');
    setDailyDate(nextStr);
    setDate(nextStr);
  };

  const loadData = async () => {
    if (!activeProjectId) {
      setData(null);
      setSummary(null);
      setDuesSummary(null);
      setLoading(false);
      return;
    }
    if (!data) {
      setLoading(true);
    }
    try {
      if (canSeeOverallFinance) {
        const [cashRes, summaryRes, expRes, duesRes] = await Promise.all([
          apiClient.get<CashbookData>(`/cashbook?project_id=${activeProjectId}`),
          apiClient.get<FinanceSummary>(`/finance/summary?project_id=${activeProjectId}`),
          expensesApi.getExpenses(activeProjectId),
          duesApi.getDues({ project_id: activeProjectId }).catch(() => ({ data: null }))
        ]);
        if (cashRes.data) setData(cashRes.data);
        if (summaryRes.data) setSummary(summaryRes.data);
        if (expRes.data) setExpenses(expRes.data);
        if (duesRes.data?.summary) setDuesSummary(duesRes.data.summary);
      } else {
        // Daily-only roles (Site Supervisor / PM): fetch ONLY the selected single day's transactions
        const [cashRes, expRes] = await Promise.all([
          apiClient.get<CashbookData>(`/cashbook?project_id=${activeProjectId}&date=${dailyDate}`),
          expensesApi.getExpenses(activeProjectId, dailyDate),
        ]);
        setSummary(null);
        setDuesSummary(null);
        if (cashRes.data) setData(cashRes.data);
        if (expRes.data) setExpenses(expRes.data);
      }
    } catch (err) {
      console.error('Failed to load finance data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [activeProjectId, dailyDate, canSeeOverallFinance]);

  useEffect(() => {
    const onDataUpdated = () => loadData();
    window.addEventListener('apni:data-updated', onDataUpdated);
    window.addEventListener('focus', onDataUpdated);
    return () => {
      window.removeEventListener('apni:data-updated', onDataUpdated);
      window.removeEventListener('focus', onDataUpdated);
    };
  }, [activeProjectId, dailyDate, canSeeOverallFinance]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('create') === 'true') {
      setShowModal(true);
    }
  }, [location.search]);

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingCashbookId(null);
    setType('DEBIT');
    setAmount('');
    setCategory('Materials');
    setDescription('');
    setReference('');
    setDate(new Date().toLocaleDateString('en-CA'));
    setFormError('');
    navigate('/finance', { replace: true });
  };

  const handleOpenEditCashbook = (tx: { rawId: string; flow: 'IN' | 'OUT'; amount: number; category: string; description: string; reference?: string; date: string }) => {
    setEditingCashbookId(tx.rawId);
    setType(tx.flow === 'IN' ? 'CREDIT' : 'DEBIT');
    setAmount(String(tx.amount));
    setCategory(tx.category || 'Other Expense');
    setDescription(tx.description || '');
    setReference(tx.reference || '');
    setDate(new Date(tx.date).toLocaleDateString('en-CA'));
    setFormError('');
    setShowModal(true);
  };

  const handleDeleteCashbook = async (rawId: string, label: string) => {
    if (!confirm(`Delete mistaken transaction "${label}"?`)) return;
    try {
      await apiClient.delete(`/cashbook/${rawId}`);
      loadData();
    } catch (err: any) {
      alert(err?.message || 'Failed to delete transaction');
    }
  };

  const handleCreateEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {
      setFormError('Amount must be a positive number.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        amount: parseFloat(amount),
        type,
        category,
        description: description || null,
        reference: reference || null,
        date,
        project_id: activeProjectId
      };
      if (editingCashbookId) {
        await apiClient.patch(`/cashbook/${editingCashbookId}`, payload);
      } else {
        await apiClient.post('/cashbook', payload);
      }
      handleCloseModal();
      loadData();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save transaction');
    } finally {
      setSaving(false);
    }
  };

  const recentTransactions = useMemo(() => {
    const cashbookItems = (data?.entries || []).map((entry) => ({
      id: `cb-${entry.id}`,
      rawId: entry.id,
      flow: (entry.type === 'CREDIT' ? 'IN' : 'OUT') as 'IN' | 'OUT',
      amount: entry.amount,
      category: entry.category,
      description: entry.description || entry.category,
      reference: entry.reference,
      date: entry.date,
      source: 'Cashbook' as const,
    }));

    const expenseItems = expenses.map((e) => ({
      id: `exp-${e.id}`,
      rawId: e.id,
      flow: 'OUT' as const,
      amount: e.amount,
      category: e.category,
      description: e.description || e.category,
      reference: undefined,
      date: e.date,
      source: 'Expense' as const,
    }));

    return [...cashbookItems, ...expenseItems]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .filter((tx) => txFilter === 'ALL' || tx.flow === txFilter)
      .slice(0, 15);
  }, [data?.entries, expenses, txFilter]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 rounded-full border-4 border-[#2648E7] border-t-transparent animate-spin" />
      </div>
    );
  }

  const currentBal = data?.currentBalance || 0;
  const budget = summary?.total_budget || 0;
  const spend = summary?.total_spent || 0;
  const available = summary?.budget_variance || 0;
  const moneyIn = data?.cashReceived ?? (summary?.cash_in || 0);
  const moneyOut = data?.cashSpent ?? (summary?.cash_out || 0);
  const netBalance = data?.currentBalance ?? (summary?.cash_flow || 0);

  // Category outflow breakdown
  const materialsCost = summary?.breakdown?.materials || 0;
  const labourCost = summary?.breakdown?.labour || 0;
  const equipmentCost = summary?.breakdown?.equipment || 0;
  const directExpensesCost = summary?.breakdown?.directExpenses || expenses.reduce((s, e) => s + e.amount, 0);
  const totalOutflow = materialsCost + labourCost + equipmentCost + directExpensesCost || (moneyOut > 0 ? moneyOut : 1);
  const categories = [
    { label: "Materials & Procurement", amount: materialsCost, color: "bg-blue-600", dotColor: "bg-blue-600" },
    { label: "Labour & Wages", amount: labourCost, color: "bg-amber-500", dotColor: "bg-amber-500" },
    { label: "Equipment & Machinery", amount: equipmentCost, color: "bg-purple-600", dotColor: "bg-purple-600" },
    { label: "Direct & Site Expenses", amount: directExpensesCost, color: "bg-emerald-600", dotColor: "bg-emerald-600" },
  ];

  const todayIso = new Date().toLocaleDateString('en-CA');
  const dayCashIn = data?.cashReceived || 0;
  const dayDirectExpOut = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const dayCashOut = (data?.cashSpent || 0) + (canSeeOverallFinance ? 0 : dayDirectExpOut);
  const dayNet = dayCashIn - dayCashOut;

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Hero (Overall Project Budget visible to Builder/Admin/Accountant only) */}
      {canSeeOverallFinance && (
      <div className="px-4 py-6 text-white shrink-0" style={{ backgroundColor: "#2648E7" }}>
        <div className="max-w-2xl mx-auto">
          <div className="flex justify-between items-end mb-1">
            <div>
              <p className="text-sm text-blue-200 font-medium mb-1">Project Budget</p>
              <p className="text-2xl font-bold" style={{ fontFamily: "var(--font-display)" }}>{fmt(budget)}</p>
            </div>
            <div className="text-right">
              <p className="text-sm text-blue-200 font-medium mb-1">Cash in Hand</p>
              <p className="text-xl font-bold">{fmt(currentBal)}</p>
            </div>
          </div>
          <p className="text-sm text-blue-200 mb-5">As of {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
          
          <div className="grid grid-cols-2 gap-3">
            {[
              { val: fmt(spend), label: "Total Accrued Spend" },
              { val: fmt(available), label: "Remaining Budget" },
            ].map((s) => (
              <div key={s.label} className="bg-white/12 rounded-xl p-3">
                <p className="text-xl font-bold">{s.val}</p>
                <p className="text-xs text-blue-200 mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      )}

      <div className="flex-1">
        <div className="max-w-2xl mx-auto px-4 py-5 space-y-6">
          {/* Daily Date Selector for non-overall-finance roles */}
          {!canSeeOverallFinance && (
            <div className="flex items-center justify-between gap-2 bg-white border border-border rounded-2xl p-3 shadow-2xs flex-wrap">
              <div>
                <p className="text-xs font-bold text-foreground">Daily Transactions</p>
                <p className="text-[11px] text-muted-foreground">Showing activity for selected day only</p>
              </div>
              <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-border">
                <button
                  type="button"
                  onClick={() => shiftDailyDate(-1)}
                  className="p-1.5 hover:bg-white rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Previous Day"
                >
                  <ChevronLeft size={14} />
                </button>
                <div className="flex items-center gap-1.5 px-2">
                  <Calendar size={14} className="text-[#2648E7]" />
                  <input
                    type="date"
                    value={dailyDate}
                    onChange={(e) => {
                      if (e.target.value) {
                        setDailyDate(e.target.value);
                        setDate(e.target.value);
                      }
                    }}
                    className="text-xs font-bold text-foreground focus:outline-none bg-transparent cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => shiftDailyDate(1)}
                  className="p-1.5 hover:bg-white rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Next Day"
                >
                  <ChevronRight size={14} />
                </button>
                {dailyDate !== todayIso && (
                  <button
                    type="button"
                    onClick={() => {
                      setDailyDate(todayIso);
                      setDate(todayIso);
                    }}
                    className="text-[10px] font-bold px-2 py-1 bg-[#2648E7]/10 text-[#2648E7] rounded-md cursor-pointer"
                  >
                    Today
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Prominent Money In, Money Out, Net Balance */}
          <div>
            <SectionLabel>{canSeeOverallFinance ? 'Cash Flow Overview' : `Day Summary (${new Date(`${dailyDate}T12:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })})`}</SectionLabel>
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="bg-emerald-50/80 border border-emerald-200/80 rounded-2xl p-3.5 flex flex-col justify-between shadow-sm">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-700">Money In</span>
                  <div className="size-6 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700">
                    <ArrowDownLeft size={13} />
                  </div>
                </div>
                <div>
                  <p className="text-sm sm:text-base font-bold text-emerald-800" style={{ fontFamily: "var(--font-display)" }}>
                    +{fmt(canSeeOverallFinance ? moneyIn : dayCashIn)}
                  </p>
                  <p className="text-[10px] text-emerald-600 font-medium">{canSeeOverallFinance ? 'Credits / Receipts' : 'Day Credits'}</p>
                </div>
              </div>

              <div className="bg-red-50/80 border border-red-200/80 rounded-2xl p-3.5 flex flex-col justify-between shadow-sm">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-red-700">Money Out</span>
                  <div className="size-6 rounded-full bg-red-100 flex items-center justify-center text-red-700">
                    <ArrowUpRight size={13} />
                  </div>
                </div>
                <div>
                  <p className="text-sm sm:text-base font-bold text-red-800" style={{ fontFamily: "var(--font-display)" }}>
                    -{fmt(canSeeOverallFinance ? moneyOut : dayCashOut)}
                  </p>
                  <p className="text-[10px] text-red-600 font-medium">{canSeeOverallFinance ? 'Debits / Outflow' : 'Day Outflow'}</p>
                </div>
              </div>

              <div className="bg-blue-50/80 border border-blue-200/80 rounded-2xl p-3.5 flex flex-col justify-between shadow-sm">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#2648E7]">{canSeeOverallFinance ? 'Balance' : 'Day Net'}</span>
                  <div className="size-6 rounded-full bg-blue-100 flex items-center justify-center text-[#2648E7]">
                    <Wallet size={13} />
                  </div>
                </div>
                <div>
                  <p className={`text-sm sm:text-base font-bold ${(canSeeOverallFinance ? netBalance : dayNet) >= 0 ? 'text-[#2648E7]' : 'text-red-600'}`} style={{ fontFamily: "var(--font-display)" }}>
                    {fmt(canSeeOverallFinance ? netBalance : dayNet)}
                  </p>
                  <p className="text-[10px] text-blue-600 font-medium">{canSeeOverallFinance ? 'Net Available' : 'Day Flow'}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className={`grid ${canSeeOverallFinance ? 'grid-cols-2' : 'grid-cols-1'} gap-3`}>
            <button
              onClick={() => {
                if (!canSeeOverallFinance) setDate(dailyDate);
                setShowModal(true);
              }}
              className="rounded-2xl p-4 flex justify-center items-center gap-2 font-bold text-sm text-center shadow-sm hover:shadow-md transition-shadow text-white cursor-pointer active:scale-98"
              style={{ backgroundColor: "#2648E7" }}
            >
              <Plus size={20} /> {canSeeOverallFinance ? 'Add Entry' : 'Add Daily Transaction'}
            </button>
            {canSeeOverallFinance && (
              <button
                onClick={() => setShowUploadModal(true)}
                className="rounded-2xl p-4 flex justify-center items-center gap-2 font-bold text-sm text-center shadow-sm hover:shadow-md transition-shadow bg-white border border-border hover:border-[#2648E7] text-[#2648E7] cursor-pointer active:scale-98"
              >
                <FileText size={20} /> Upload Invoice
              </button>
            )}
          </div>

          {/* Outstanding Dues Banner (Overall finance roles only) */}
          {canSeeOverallFinance && duesSummary && duesSummary.total_due_amount > 0 && (
            <div className="bg-gradient-to-br from-red-50 via-red-50/80 to-orange-50/60 border border-red-200/90 rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-all">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div className="size-11 rounded-2xl bg-red-100 flex items-center justify-center text-red-600 shrink-0 shadow-xs mt-0.5 sm:mt-0">
                    <IndianRupee size={22} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="text-xs font-black text-red-800 uppercase tracking-wider">
                        Outstanding Dues
                      </span>
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-red-200/80 text-red-800 shrink-0">
                        {duesSummary.count_pending} pending
                      </span>
                    </div>
                    <p className="text-xl sm:text-2xl font-black text-red-700 tracking-tight leading-none" style={{ fontFamily: "var(--font-display)" }}>
                      ₹{duesSummary.total_due_amount.toLocaleString('en-IN')}
                    </p>
                    <p className="text-[11px] text-red-600/80 font-medium mt-1">
                      Settled to date: ₹{duesSummary.total_paid_amount.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/finance?tab=dues')}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm hover:bg-red-700 active:scale-98 transition-all shrink-0 bg-red-600 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>View & Pay Dues</span>
                  <ArrowUpRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Where Did The Money Go? Category Outflow Breakdown (Overall finance roles only) */}
          {canSeeOverallFinance && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <SectionLabel>Category Outflow Breakdown</SectionLabel>
              <span className="text-[11px] font-semibold text-muted-foreground">
                Total: {fmt(totalOutflow > 1 ? totalOutflow : 0)}
              </span>
            </div>
            <Card className="p-4 space-y-3">
              {/* Multi-segment stacked bar */}
              <div className="h-2.5 w-full bg-muted rounded-full overflow-hidden flex">
                {categories.map((cat, i) => {
                  const pct = totalOutflow > 1 ? (cat.amount / totalOutflow) * 100 : 0;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={i}
                      className={`${cat.color} transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                      title={`${cat.label}: ${pct.toFixed(1)}%`}
                    />
                  );
                })}
              </div>

              {/* Category list items */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {categories.map((cat, i) => {
                  const pct = totalOutflow > 1 ? Math.round((cat.amount / totalOutflow) * 100) : 0;
                  return (
                    <div key={i} className="flex items-center justify-between p-2.5 rounded-xl bg-muted/40 border border-border/50">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`size-2 rounded-full ${cat.dotColor} shrink-0`} />
                        <span className="text-xs font-semibold text-foreground truncate">{cat.label}</span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-xs font-bold text-foreground">{fmt(cat.amount)}</span>
                        <span className="text-[10px] text-muted-foreground ml-1">({pct}%)</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
          )}

          {/* Recent Transactions (Money In & Money Out) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
              <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest">
                Recent Transactions
              </p>
              <div className="inline-flex items-center gap-1 bg-white border border-border rounded-xl p-0.5 shadow-2xs">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'IN', label: 'Money In' },
                    { id: 'OUT', label: 'Money Out' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setTxFilter(pill.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      txFilter === pill.id
                        ? pill.id === 'IN'
                          ? 'bg-emerald-600 text-white'
                          : pill.id === 'OUT'
                          ? 'bg-red-600 text-white'
                          : 'bg-[#2648E7] text-white'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>
            <Card className="overflow-hidden">
              {recentTransactions.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground text-sm font-semibold">
                  No transactions found
                </div>
              ) : (
                recentTransactions.map((tx, i) => {
                  const isIn = tx.flow === 'IN';
                  return (
                    <div key={tx.id}>
                      {i > 0 && <div className="h-px bg-border mx-4" />}
                      <div className="px-4 py-3.5 flex items-center gap-3">
                        <div
                          className={`size-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isIn ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-500'
                          }`}
                        >
                          {isIn ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="font-semibold text-foreground text-sm truncate">
                              {tx.description}
                            </p>
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                isIn
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {isIn ? 'Money In' : 'Money Out'}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {new Date(tx.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {tx.category} · {tx.source}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <p
                            className={`font-bold text-sm ${
                              isIn ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {isIn ? '+' : '-'}{fmt(tx.amount)}
                          </p>
                          {isAdmin && tx.source === 'Cashbook' && (
                            <div className="flex items-center gap-0.5 ml-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEditCashbook(tx)}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-[#2648E7] hover:bg-blue-50 cursor-pointer"
                                title="Edit Transaction"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCashbook(tx.rawId, tx.description)}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Delete Transaction"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </Card>
          </div>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-2xl border border-border shadow-xl">
            <div className="flex justify-between items-center p-5 border-b border-border">
              <h2 className="font-bold text-foreground text-lg" style={{ fontFamily: "var(--font-display)" }}>
                {editingCashbookId ? 'Edit Transaction' : 'Add Transaction'}
              </h2>
              <button onClick={handleCloseModal} className="p-1.5 hover:bg-muted rounded-xl transition-colors">
                <X size={18} className="text-muted-foreground" />
              </button>
            </div>
            
            <form onSubmit={handleCreateEntry} className="p-5">
              {formError && <div className="p-3 mb-4 bg-red-50 text-red-600 rounded-xl text-xs font-semibold">{formError}</div>}
              
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <label className={`flex flex-col items-center gap-1 p-3 rounded-xl border-2 cursor-pointer transition-colors ${type === 'CREDIT' ? 'border-emerald-500 bg-emerald-50' : 'border-border hover:bg-muted'}`}>
                    <input
                      type="radio"
                      name="entrytype"
                      checked={type === 'CREDIT'}
                      onChange={() => {
                        setType('CREDIT');
                        setCategory('Client Payment');
                      }}
                      className="hidden"
                    />
                    <span className="text-xs font-bold text-emerald-600">Money In</span>
                  </label>
                  <label className={`flex flex-col items-center gap-1 p-3 rounded-xl border-2 cursor-pointer transition-colors ${type === 'DEBIT' ? 'border-red-500 bg-red-50' : 'border-border hover:bg-muted'}`}>
                    <input
                      type="radio"
                      name="entrytype"
                      checked={type === 'DEBIT'}
                      onChange={() => {
                        setType('DEBIT');
                        setCategory('Materials');
                      }}
                      className="hidden"
                    />
                    <span className="text-xs font-bold text-red-500">Money Out</span>
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Amount (₨)</label>
                  <input type="number" required min="1" step="0.01" className="w-full p-3 border border-border rounded-xl text-sm outline-none focus:border-[#2648E7] font-bold" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Date</label>
                    <input type="date" required className="w-full p-3 border border-border rounded-xl text-sm outline-none focus:border-[#2648E7] font-medium" value={date} onChange={e => setDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Category</label>
                    <select required className="w-full p-3 border border-border rounded-xl text-sm outline-none focus:border-[#2648E7] font-medium bg-white" value={category} onChange={e => setCategory(e.target.value)}>
                      {type === 'DEBIT' ? (
                        <>
                          <option>Materials</option>
                          <option>Labor Wages</option>
                          <option>Fuel/Logistics</option>
                          <option>Petty Cash</option>
                          <option>Other Expense</option>
                        </>
                      ) : (
                        <>
                          <option>Client Payment</option>
                          <option>Loan/Advance</option>
                          <option>Scrap Sale</option>
                          <option>Other Income</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Description</label>
                  <input type="text" className="w-full p-3 border border-border rounded-xl text-sm outline-none focus:border-[#2648E7] font-medium" value={description} onChange={e => setDescription(e.target.value)} placeholder="What was this for?" />
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2 pt-2">
                <button type="button" onClick={handleCloseModal} className="px-4 py-2.5 text-sm font-bold text-muted-foreground hover:bg-muted rounded-xl transition-colors">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-bold text-white rounded-xl transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2" style={{ backgroundColor: "#2648E7" }}>
                  {saving && <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                  Save Transaction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {canSeeOverallFinance && (
        <UploadInvoiceModal
          isOpen={showUploadModal}
          onClose={() => setShowUploadModal(false)}
          onSuccess={() => { loadData(); }}
          projectId={activeProjectId}
        />
      )}
    </div>
  );
}
