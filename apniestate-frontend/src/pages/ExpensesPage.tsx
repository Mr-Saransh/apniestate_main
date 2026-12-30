import React, { useState, useEffect, useMemo } from 'react';
import {
  Receipt,
  Calendar,
  Plus,
  X,
  Pencil,
  Trash2,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Building2,
  Lock,
  FileText,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { PH, Card, Chip, SrchBar } from '@/components/shared/FigmaComponents';
import { expensesApi, type Expense, type OrgExpenseSummaryResponse } from '@/api/expenses';
import { useProject } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import DateRangeFilter from '@/components/shared/DateRangeFilter';
import ChallanCameraUpload from '@/components/shared/ChallanCameraUpload';
import { uploadAssetFile } from '@/utils/fileUpload';
import { isWithinDateRange } from '@/utils/dateFilter';
import UnifiedDocumentEditorModal from '@/components/documents/UnifiedDocumentEditorModal';
import { mapExpenseToDocumentPayload } from '@/utils/documentMappers';

const CATEGORIES = ['Materials', 'Fuel', 'Meals', 'Tools', 'Maintenance', 'Travel', 'Labour', 'Site Utilities', 'Other'];

export default function ExpensesPage() {
  const { activeProjectId } = useProject();
  const { user } = useAuth();
  const isOrgViewer = user?.role === 'BUILDER' || user?.role === 'ADMIN' || user?.role === 'ACCOUNTANT';
  const canApprove = user?.role === 'BUILDER' || user?.role === 'ADMIN';
  const isSupervisorDaily = user?.role === 'SITE_SUPERVISOR';
  const [selectedDate, setSelectedDate] = useState(() => new Date().toLocaleDateString('en-CA'));

  // View scope for Builders/Accountants vs strictly project-scoped for PMs/Supervisors
  const [scope, setScope] = useState<'project' | 'org'>('project');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Org overview state (Builder / Admin / Accountant only)
  const [orgPeriod, setOrgPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('monthly');
  const [orgProjectId, setOrgProjectId] = useState<string>('');
  const [orgFrom, setOrgFrom] = useState('');
  const [orgTo, setOrgTo] = useState('');
  const [orgData, setOrgData] = useState<OrgExpenseSummaryResponse | null>(null);
  const [orgLoading, setOrgLoading] = useState(false);

  // Modal state (Create or Edit)
  const [showModal, setShowModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Materials');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [docExpense, setDocExpense] = useState<Expense | null>(null);

  useEffect(() => {
    if (!isOrgViewer && scope === 'org') {
      setScope('project');
    }
  }, [isOrgViewer, scope]);

  useEffect(() => {
    if (scope === 'project' && activeProjectId) {
      fetchProjectExpenses();
    }
  }, [activeProjectId, scope, selectedDate, isSupervisorDaily]);

  useEffect(() => {
    const onDataUpdated = () => {
      if (scope === 'project' && activeProjectId) fetchProjectExpenses();
      else if (scope === 'org' && isOrgViewer) fetchOrgExpenses();
    };
    window.addEventListener('apni:data-updated', onDataUpdated);
    window.addEventListener('focus', onDataUpdated);
    return () => {
      window.removeEventListener('apni:data-updated', onDataUpdated);
      window.removeEventListener('focus', onDataUpdated);
    };
  }, [activeProjectId, scope, isOrgViewer, selectedDate]);

  useEffect(() => {
    if (scope === 'org' && isOrgViewer) {
      fetchOrgExpenses();
    }
  }, [scope, isOrgViewer, orgPeriod, orgProjectId, orgFrom, orgTo, selectedCategory]);

  const fetchProjectExpenses = async () => {
    try {
      setLoading(true);
      const res = await expensesApi.getExpenses(activeProjectId!, isSupervisorDaily ? selectedDate : undefined);
      setExpenses(res.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchOrgExpenses = async () => {
    try {
      setOrgLoading(true);
      const res = await expensesApi.getOrgExpenses({
        period: orgPeriod,
        from: orgPeriod === 'custom' ? orgFrom : undefined,
        to: orgPeriod === 'custom' ? orgTo : undefined,
        projectId: orgProjectId || undefined,
        category: selectedCategory !== 'ALL' ? selectedCategory : undefined,
      });
      if (res.data) setOrgData(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setOrgLoading(false);
    }
  };

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      const matchesSearch =
        !search ||
        e.description?.toLowerCase().includes(search.toLowerCase()) ||
        e.category.toLowerCase().includes(search.toLowerCase());
      if (!matchesSearch) return false;
      if (selectedCategory !== 'ALL' && e.category !== selectedCategory) return false;
      return isWithinDateRange(e.date, fromDate, toDate);
    });
  }, [expenses, search, selectedCategory, fromDate, toDate]);

  // Daily total & category breakdown for active project view (local IST calendar day)
  const todayStr = new Date().toLocaleDateString('en-CA');
  const dailySummary = useMemo(() => {
    let todayTotal = 0;
    let filteredTotal = 0;
    const byCat: Record<string, number> = {};

    expenses.forEach((e) => {
      const dStr = new Date(e.date).toISOString().split('T')[0];
      if (dStr === todayStr) todayTotal += e.amount;
    });

    filtered.forEach((e) => {
      filteredTotal += e.amount;
      byCat[e.category] = (byCat[e.category] || 0) + e.amount;
    });

    return { todayTotal, filteredTotal, count: filtered.length, byCat };
  }, [expenses, filtered, todayStr]);

  const formatMoney = (val: number) => `₹${val.toLocaleString('en-IN')}`;

  const openCreateModal = () => {
    setEditingExpense(null);
    setAmount('');
    setCategory('Materials');
    setDescription('');
    setDate(isSupervisorDaily ? selectedDate : new Date().toLocaleDateString('en-CA'));
    setReceiptFile(null);
    setReceiptUrl(null);
    setShowModal(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setAmount(String(exp.amount));
    setCategory(exp.category || 'Other');
    setDescription(exp.description || '');
    setDate(new Date(exp.date).toISOString().split('T')[0]);
    setReceiptFile(null);
    setReceiptUrl(exp.receipt_url || null);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId && !editingExpense) return;
    try {
      setSubmitting(true);
      let finalReceiptUrl = receiptUrl;
      if (receiptFile) {
        finalReceiptUrl = await uploadAssetFile(receiptFile, { scope: 'receipts' });
      }

      if (editingExpense) {
        await expensesApi.updateExpense(editingExpense.id, {
          amount: Number(amount),
          category,
          description,
          date,
          receipt_url: finalReceiptUrl,
        });
      } else {
        await expensesApi.createExpense({
          amount: Number(amount),
          category,
          description,
          date,
          project_id: activeProjectId,
          receipt_url: finalReceiptUrl,
        });
      }

      setShowModal(false);
      if (scope === 'org' && isOrgViewer) {
        fetchOrgExpenses();
      } else {
        fetchProjectExpenses();
      }
    } catch (err: any) {
      console.error(err);
      alert(err?.message || 'Failed to save expense');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (exp: Expense) => {
    if (!confirm(`Delete expense "${exp.description || exp.category}" (${formatMoney(exp.amount)})?`)) return;
    try {
      await expensesApi.deleteExpense(exp.id);
      if (scope === 'org') fetchOrgExpenses();
      else fetchProjectExpenses();
    } catch (err: any) {
      alert(err?.message || 'Unable to delete expense record');
    }
  };

  const handleStatusChange = async (exp: Expense, status: 'APPROVED' | 'REJECTED') => {
    try {
      await expensesApi.updateExpense(exp.id, { status });
      if (scope === 'org') fetchOrgExpenses();
      else fetchProjectExpenses();
    } catch (err: any) {
      alert(err?.message || 'Failed to update approval status');
    }
  };

  const isLockedForUser = (exp: Expense) => {
    if (isOrgViewer) return false;
    return exp.status === 'APPROVED' || exp.status === 'PAID';
  };

  const renderExpenseCard = (e: Expense, showProjectBadge = false) => {
    const isPoDerived = e.source_type === 'PO';
    const locked = isLockedForUser(e);

    return (
      <Card key={e.id} noPad>
        <div className="p-4 flex flex-col h-full gap-2.5">
          <div className="flex justify-between items-start gap-2">
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-foreground leading-snug truncate">
                {e.description || 'General Expense'}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                  {e.category}
                </span>
                {showProjectBadge && e.project?.name && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-[#2648E7]">
                    {e.project.name}
                  </span>
                )}
              </div>
            </div>
            <Chip color={e.status === 'APPROVED' || e.status === 'PAID' ? 'green' : e.status === 'REJECTED' ? 'red' : 'yellow'}>
              {e.status}
            </Chip>
          </div>

          <div className="flex items-baseline justify-between">
            <span className="text-lg font-black text-foreground">{formatMoney(e.amount)}</span>
            {e.receipt_url && (
              <a
                href={e.receipt_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-semibold text-[#2648E7] hover:underline flex items-center gap-1"
              >
                Receipt <ExternalLink size={11} />
              </a>
            )}
          </div>

          <div className="mt-auto pt-2.5 border-t border-border flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
            <div className="flex items-center gap-1">
              <Calendar size={12} /> {new Date(e.date).toLocaleDateString('en-IN')}
            </div>
            {e.user?.name && <span className="truncate">• {e.user.name}</span>}
            <div className="flex-1" />

            {!isPoDerived && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDocExpense(e)}
                  className="p-1 text-slate-500 hover:text-[#2648E7] hover:bg-blue-50 rounded cursor-pointer"
                  title="Customize / Export Expense Voucher"
                >
                  <FileText size={13} />
                </button>
                {canApprove && e.status === 'PENDING' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(e, 'APPROVED')}
                      className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                      title="Approve expense"
                    >
                      <CheckCircle2 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(e, 'REJECTED')}
                      className="p-1 text-red-500 hover:bg-red-50 rounded"
                      title="Reject expense"
                    >
                      <XCircle size={14} />
                    </button>
                  </>
                )}

                {locked ? (
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400" title="Approved expenses are locked">
                    <Lock size={11} /> Locked
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditModal(e)}
                      className="p-1 text-slate-500 hover:text-[#2648E7] hover:bg-blue-50 rounded"
                      title="Edit expense"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(e)}
                      className="p-1 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded"
                      title="Delete expense"
                    >
                      <Trash2 size={13} />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <PH title="Expenses" sub="Daily project expenses & categorized spending" />

        {isOrgViewer && (
          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-border self-start">
            <button
              type="button"
              onClick={() => setScope('project')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                scope === 'project' ? 'bg-white text-[#2648E7] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Active Project
            </button>
            <button
              type="button"
              onClick={() => setScope('org')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                scope === 'org' ? 'bg-white text-[#2648E7] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 size={13} /> Organization Overview
            </button>
          </div>
        )}
      </div>

      {scope === 'project' ? (
        <>
          {/* Compact Daily Summary */}
          <div className={`grid ${isSupervisorDaily ? 'grid-cols-2' : 'grid-cols-3'} gap-2.5`}>
            <Card className="p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {isSupervisorDaily ? 'Day Total' : "Today's Total"}
              </p>
              <p className="text-base sm:text-lg font-black text-foreground mt-0.5">
                {formatMoney(isSupervisorDaily ? dailySummary.filteredTotal : dailySummary.todayTotal)}
              </p>
            </Card>
            {!isSupervisorDaily && (
              <Card className="p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Filtered Total</p>
                <p className="text-base sm:text-lg font-black text-[#2648E7] mt-0.5">{formatMoney(dailySummary.filteredTotal)}</p>
              </Card>
            )}
            <Card className="p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Entries</p>
              <p className="text-base sm:text-lg font-black text-foreground mt-0.5">{dailySummary.count}</p>
            </Card>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1" onChange={(e: any) => setSearch(e.target.value)}>
              <SrchBar placeholder="Search expenses..." />
            </div>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-2 bg-white border border-border rounded-lg text-xs font-semibold outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="ALL">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <button
              onClick={openCreateModal}
              className="px-3 py-2 bg-primary text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm hover:bg-primary/90 transition-colors cursor-pointer"
            >
              <Plus size={14} /> Log Expense
            </button>
          </div>

          {isSupervisorDaily ? (
            <div className="flex items-center justify-between gap-2 bg-white border border-border rounded-xl px-3 py-2">
              <span className="text-xs font-semibold text-muted-foreground">Selected Date</span>
              <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date(`${selectedDate}T12:00:00`);
                    d.setDate(d.getDate() - 1);
                    setSelectedDate(d.toLocaleDateString('en-CA'));
                  }}
                  className="p-1 hover:bg-white rounded text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Previous Day"
                >
                  <ChevronLeft size={14} />
                </button>
                <div className="flex items-center gap-1.5 px-2">
                  <Calendar size={13} className="text-[#2648E7]" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    className="text-xs font-bold text-foreground bg-transparent focus:outline-none cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date(`${selectedDate}T12:00:00`);
                    d.setDate(d.getDate() + 1);
                    setSelectedDate(d.toLocaleDateString('en-CA'));
                  }}
                  className="p-1 hover:bg-white rounded text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Next Day"
                >
                  <ChevronRight size={14} />
                </button>
                {selectedDate !== todayStr && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayStr)}
                    className="text-[10px] font-bold px-2 py-0.5 bg-[#2648E7]/10 text-[#2648E7] rounded cursor-pointer"
                  >
                    Today
                  </button>
                )}
              </div>
            </div>
          ) : (
            <DateRangeFilter
              fromDate={fromDate}
              toDate={toDate}
              onChange={(from, to) => {
                setFromDate(from);
                setToDate(to);
              }}
              label="Filter Expenses by Date"
            />
          )}

          {loading ? (
            <div className="py-12 flex justify-center">
              <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center bg-white rounded-2xl border border-border">
              <Receipt className="mx-auto text-muted-foreground opacity-50 mb-3" size={32} />
              <h3 className="font-bold text-foreground">No expenses found</h3>
              <p className="text-xs text-muted-foreground mt-1">
                {expenses.length === 0
                  ? 'Start logging daily expenses for this project'
                  : 'No expenses match the selected filters.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filtered.map((e) => renderExpenseCard(e, false))}
            </div>
          )}
        </>
      ) : (
        /* Organization-wide Builder / Accountant Overview */
        <div className="space-y-4">
          <Card className="p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(['daily', 'weekly', 'monthly', 'custom'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setOrgPeriod(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer border transition-colors ${
                      orgPeriod === p
                        ? 'bg-[#2648E7] text-white border-[#2648E7]'
                        : 'bg-slate-50 text-slate-700 border-border hover:bg-slate-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={orgProjectId}
                  onChange={(e) => setOrgProjectId(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-border rounded-lg text-xs font-semibold outline-none"
                >
                  <option value="">All Organization Projects</option>
                  {(orgData?.projects || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-border rounded-lg text-xs font-semibold outline-none"
                >
                  <option value="ALL">All Categories</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {orgPeriod === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
                <input
                  type="date"
                  value={orgFrom}
                  onChange={(e) => setOrgFrom(e.target.value)}
                  className="px-2.5 py-1.5 border border-border rounded-lg text-xs font-medium"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <input
                  type="date"
                  value={orgTo}
                  onChange={(e) => setOrgTo(e.target.value)}
                  className="px-2.5 py-1.5 border border-border rounded-lg text-xs font-medium"
                />
              </div>
            )}
          </Card>

          {orgLoading ? (
            <div className="py-12 flex justify-center">
              <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <Card className="p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Spend</p>
                  <p className="text-lg font-black text-foreground mt-0.5">
                    {formatMoney(orgData?.summary?.total_amount || 0)}
                  </p>
                </Card>
                <Card className="p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Approved</p>
                  <p className="text-lg font-black text-emerald-600 mt-0.5">
                    {formatMoney(orgData?.summary?.approved_amount || 0)}
                  </p>
                </Card>
                <Card className="p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Pending Approval</p>
                  <p className="text-lg font-black text-amber-600 mt-0.5">
                    {formatMoney(orgData?.summary?.pending_amount || 0)}
                  </p>
                </Card>
                <Card className="p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Expense Records</p>
                  <p className="text-lg font-black text-[#2648E7] mt-0.5">{orgData?.summary?.expense_count || 0}</p>
                </Card>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Card className="p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
                    Project-Wise Breakdown
                  </h4>
                  {(orgData?.project_breakdown || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No project expenses in selected period.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {(orgData?.project_breakdown || []).map((p) => (
                        <div key={p.project_id} className="flex items-center justify-between text-xs border-b border-border/60 pb-1.5 last:border-0">
                          <div>
                            <p className="font-bold text-foreground">{p.project_name}</p>
                            <p className="text-[10px] text-muted-foreground">{p.count} entries</p>
                          </div>
                          <div className="text-right">
                            <p className="font-black text-foreground">{formatMoney(p.total)}</p>
                            {p.pending > 0 && (
                              <p className="text-[10px] text-amber-600">{formatMoney(p.pending)} pending</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
                    Categorized Expenditure
                  </h4>
                  {(orgData?.category_breakdown || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No categorized data in selected period.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {(orgData?.category_breakdown || []).map((c) => (
                        <div key={c.category} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-semibold text-foreground">
                              {c.category} ({c.count})
                            </span>
                            <span className="font-bold text-foreground">
                              {formatMoney(c.total)} · {c.percentage}%
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-[#2648E7] rounded-full" style={{ width: `${Math.min(100, c.percentage)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(orgData?.records || [])
                  .filter(
                    (r) =>
                      !search ||
                      r.description?.toLowerCase().includes(search.toLowerCase()) ||
                      r.category.toLowerCase().includes(search.toLowerCase()) ||
                      r.project?.name?.toLowerCase().includes(search.toLowerCase())
                  )
                  .map((e) => renderExpenseCard(e, true))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Log / Edit Expense Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-xl animate-in zoom-in-95 duration-200">
            <div className="px-5 py-4 border-b border-border flex justify-between items-center bg-gray-50/50 sticky top-0 z-10">
              <h3 className="font-bold text-foreground">{editingExpense ? 'Edit Expense' : 'Log Daily Expense'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 rounded-full hover:bg-black/5 transition-colors">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5 block">Amount (₹)</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-white border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all font-bold"
                  placeholder="0"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5 block">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-white border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5 block">Description</label>
                <input
                  required
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-white border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                  placeholder="e.g. Site Diesel / Hardware Purchase"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5 block">Date</label>
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-white border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all font-bold"
                />
              </div>

              <div>
                <ChallanCameraUpload
                  label="Receipt / Supporting Document (Optional)"
                  helperText="Attach bill image or PDF receipt"
                  value={receiptFile}
                  currentUrl={receiptUrl}
                  onChange={(file, previewDataUrl) => {
                    setReceiptFile(file);
                    if (!file && !previewDataUrl) setReceiptUrl(null);
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 mt-2 bg-primary hover:bg-primary/90 text-white rounded-xl text-sm font-bold shadow-sm transition-colors disabled:opacity-70 cursor-pointer"
              >
                {submitting ? 'Saving...' : editingExpense ? 'Update Expense' : 'Save Expense'}
              </button>
            </form>
          </div>
        </div>
      )}
      {docExpense && (
        <UnifiedDocumentEditorModal
          isOpen={Boolean(docExpense)}
          onClose={() => setDocExpense(null)}
          docType="EXPENSE_RECEIPT"
          entityId={docExpense.id}
          title={`Expense Voucher — EXP-${docExpense.id.slice(-6).toUpperCase()}`}
          payload={mapExpenseToDocumentPayload(docExpense)}
          isFinalized={docExpense.status === 'APPROVED' || docExpense.status === 'PAID'}
        />
      )}
    </div>
  );
}
