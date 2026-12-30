import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Archive,
  Calendar,
  Clock,
  Star,
  Download,
  Trash2,
  Search,
  Wallet,
  Plus,
  Minus,
  ArrowUpRight,
  Package,
  X,
  SlidersHorizontal,
  Pencil,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { canManageDailyFinance, canViewCriticalFinance, isAdminRole } from '@/utils/rbac';
import { Card } from '@/components/ui/card';
import {
  purchaseApi,
  type ReceivedSummary,
  type InventorySummary,
  type ConsumptionLog,
  type MaterialsBudgetSummary,
  type MaterialsStatsSummary,
  type VendorSummary,
} from '@/api/purchase';
import { duesApi } from '@/api/dues';
import DateRangeFilter from '@/components/shared/DateRangeFilter';
import { isWithinDateRange } from '@/utils/dateFilter';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface MaterialsTabProps {
  projectId: string;
  received: ReceivedSummary[];
  inventory: InventorySummary[];
  consumptionLogs: ConsumptionLog[];
  vendors: VendorSummary[];
  budget?: MaterialsBudgetSummary;
  stats?: MaterialsStatsSummary;
  onRefresh: () => void;
  onOpenAddEntry: () => void;
  onEditEntry?: (entry: ReceivedSummary) => void;
  onRateVendor: (vendorId: string, vendorName: string) => void;
}

export default function MaterialsTab({
  projectId,
  received,
  inventory,
  consumptionLogs,
  vendors,
  budget,
  stats,
  onRefresh,
  onOpenAddEntry,
  onEditEntry,
  onRateVendor,
}: MaterialsTabProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canSeeFinance = canViewCriticalFinance(user);
  const canSeeEntryAmounts = canManageDailyFinance(user);
  const isAdmin = isAdminRole(user);

  const [subView, setSubView] = useState<'entries' | 'stock'>('entries');
  const [searchQuery, setSearchQuery] = useState('');
  const [vendorFilter, setVendorFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | 'PAID' | 'DUE'>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const activeFilterCount =
    (vendorFilter !== 'ALL' ? 1 : 0) +
    (paymentFilter !== 'ALL' ? 1 : 0) +
    (fromDate || toDate ? 1 : 0);

  // Quick Pay Due modal state
  const [payDueTarget, setPayDueTarget] = useState<ReceivedSummary | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('UPI');
  const [payRef, setPayRef] = useState('');
  const [paySaving, setPaySaving] = useState(false);

  // Stock usage modal state
  const [consumeTarget, setConsumeTarget] = useState<InventorySummary | null>(null);
  const [consumeQty, setConsumeQty] = useState('');
  const [consumeSaving, setConsumeSaving] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return received.filter((r) => {
      if (!isWithinDateRange(r.receivedAt || r.received, fromDate, toDate)) return false;
      if (vendorFilter !== 'ALL' && r.vendorId !== vendorFilter) return false;
      if (paymentFilter === 'PAID' && (r.remainingDue || 0) > 0) return false;
      if (paymentFilter === 'DUE' && (r.remainingDue || 0) <= 0) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.vendor.toLowerCase().includes(q) ||
        (r.poNumber || '').toLowerCase().includes(q) ||
        (r.challanNumber || '').toLowerCase().includes(q) ||
        (r.fullItems || []).some((it) => it.name.toLowerCase().includes(q))
      );
    });
  }, [received, fromDate, toDate, vendorFilter, paymentFilter, searchQuery]);

  const handleDownloadPDF = async (r: ReceivedSummary) => {
    const doc = new jsPDF();
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();

    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 38, 'F');
    doc.setFillColor(38, 72, 231);
    doc.rect(0, 38, pageW, 3, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.setFont('helvetica', 'bold');
    doc.text('MATERIAL RECEIPT SLIP', 14, 22);

    doc.setFontSize(9.5);
    doc.setTextColor(180, 195, 255);
    doc.text(`Ref: ${r.poNumber || r.id}${r.challanNumber ? ` · Challan #${r.challanNumber}` : ''}`, 14, 30);

    doc.setFontSize(9);
    doc.text('DATE', pageW - 14, 18, { align: 'right' });
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.text(`${r.received}${r.receivedTime ? ` · ${r.receivedTime}` : ''}`, pageW - 14, 24, { align: 'right' });

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10.5);
    doc.text('Vendor & Receipt Details', 14, 52);

    doc.setDrawColor(38, 72, 231);
    doc.setLineWidth(0.8);
    doc.line(14, 55, 58, 55);

    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.text('Vendor:', 14, 64);
    doc.text('Quality:', 14, 71);
    if (canSeeEntryAmounts) {
      doc.text('Total Value:', 115, 64);
      doc.text('Payment:', 115, 71);
    }

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(r.vendor, 36, 64);
    doc.text(r.quality, 36, 71);
    if (canSeeEntryAmounts) {
      doc.text(r.amount || '₹0', 145, 64);
      const payLabel =
        (r.remainingDue || 0) > 0
          ? `Due ₹${Math.round(r.remainingDue || 0).toLocaleString('en-IN')}`
          : 'Settled';
      doc.text(payLabel, 145, 71);
    }

    let currentY = 80;
    if (r.fullItems && r.fullItems.length > 0) {
      autoTable(doc, {
        startY: currentY,
        head: canSeeEntryAmounts ? [['Material', 'Qty', 'Rate (₹)', 'Total (₹)']] : [['Material', 'Qty']],
        body: r.fullItems.map((item) =>
          canSeeEntryAmounts
            ? [
                item.name,
                `${item.qty} ${item.unit}`,
                `₹${(item.price || 0).toLocaleString('en-IN')}`,
                `₹${(item.total || 0).toLocaleString('en-IN')}`,
              ]
            : [item.name, `${item.qty} ${item.unit}`]
        ),
        headStyles: { fillColor: [38, 72, 231] },
        styles: { fontSize: 9 },
      });
      currentY = (doc as any).lastAutoTable?.finalY || currentY;
    }

    if (r.billUrl) {
      try {
        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.src = r.billUrl;
        await new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve;
        });
        const maxWidth = 175;
        const maxHeight = pageH - 60;
        const scale = Math.min(maxWidth / (img.width || 1), maxHeight / (img.height || 1));
        const width = (img.width || 100) * scale;
        const height = (img.height || 100) * scale;
        if (currentY + 20 + height > pageH - 20) {
          doc.addPage();
          doc.addImage(img, 'JPEG', 14, 20, width, height);
        } else {
          doc.addImage(img, 'JPEG', 14, currentY + 14, width, height);
        }
      } catch (err) {
        console.error('PDF attachment error', err);
      }
    }

    doc.save(`Material_${r.poNumber || r.id}.pdf`);
  };

  const handleDeleteEntry = async (entry: ReceivedSummary) => {
    if (
      !confirm(
        `Delete this material entry (${entry.name})? Site stock, vendor due, and linked finance record will roll back cleanly.`
      )
    ) {
      return;
    }
    setDeletingId(entry.id);
    try {
      await purchaseApi.performAction('DELETE_MATERIAL_ENTRY', { grnId: entry.id, projectId });
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Failed to delete material entry');
    } finally {
      setDeletingId(null);
    }
  };

  const handlePayDueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payDueTarget?.dueId) return;
    const amt = Number(payAmount) || 0;
    if (amt <= 0) return;
    setPaySaving(true);
    try {
      await duesApi.payDue(payDueTarget.dueId, {
        amount: amt,
        payment_method: payMethod,
        reference: payRef.trim() || undefined,
        notes: `Settled via Materials Tab (${payDueTarget.vendor})`,
      });
      setPayDueTarget(null);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Failed to record payment');
    } finally {
      setPaySaving(false);
    }
  };

  const handleConsumeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consumeTarget) return;
    const qty = Number(consumeQty) || 0;
    if (qty <= 0) return;
    setConsumeSaving(true);
    try {
      await purchaseApi.performAction('CONSUME_MATERIAL', {
        projectId,
        items: [{ inventoryItemId: consumeTarget.id, materialName: consumeTarget.material, quantity: qty }],
      });
      setConsumeTarget(null);
      setConsumeQty('');
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Failed to record material usage');
    } finally {
      setConsumeSaving(false);
    }
  };

  const budgetPct = Math.min(100, Math.max(0, budget?.utilization || 0));
  const overBudget = Boolean(budget?.configured && budget.allocated > 0 && budget.spent > budget.allocated);

  return (
    <div className="space-y-4">
      {/* ─── Budget & Finance Connected Strip (finance-privileged only) ─── */}
      {canSeeFinance && (
      <div className="bg-white rounded-2xl border border-border p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Purchased</span>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
              ₹{Math.round(stats?.totalPurchased || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Paid (Finance)</span>
            <p className="text-sm sm:text-base font-extrabold text-emerald-800 tabular-nums mt-0.5">
              ₹{Math.round(stats?.totalPaid || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPaymentFilter((p) => (p === 'DUE' ? 'ALL' : 'DUE'))}
            className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
              paymentFilter === 'DUE'
                ? 'bg-rose-100 border-rose-300'
                : 'bg-rose-50/70 border-rose-200/70 hover:bg-rose-50'
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Vendor Dues</span>
            <p className="text-sm sm:text-base font-extrabold text-rose-800 tabular-nums mt-0.5">
              ₹{Math.round(stats?.totalDue || 0).toLocaleString('en-IN')}
            </p>
          </button>
          <button
            type="button"
            onClick={() => navigate('/finance?tab=budgets')}
            className="text-left p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/70 hover:bg-blue-100/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#2648E7]">Materials Budget</span>
              <ArrowUpRight size={12} className="text-[#2648E7]" />
            </div>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
              {budget?.configured
                ? `₹${Math.round(budget.allocated).toLocaleString('en-IN')}`
                : 'Set Budget'}
            </p>
          </button>
        </div>

        {budget?.configured && budget.allocated > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className={overBudget ? 'text-rose-700 font-bold' : 'text-slate-600'}>
                Budget Used: ₹{Math.round(budget.spent).toLocaleString('en-IN')} ({budget.utilization}%)
              </span>
              <span className="text-slate-500">
                {budget.remaining >= 0
                  ? `Remaining: ₹${Math.round(budget.remaining).toLocaleString('en-IN')}`
                  : `Overrun: ₹${Math.round(Math.abs(budget.remaining)).toLocaleString('en-IN')}`}
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  overBudget ? 'bg-rose-600' : budgetPct > 85 ? 'bg-amber-500' : 'bg-[#2648E7]'
                }`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
          </div>
        )}
      </div>
      )}

      {/* ─── Entries vs Stock & Usage Switcher ──────────────────────── */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex p-1 bg-muted rounded-xl">
          <button
            type="button"
            onClick={() => setSubView('entries')}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              subView === 'entries' ? 'bg-white shadow-2xs text-[#2648E7]' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Material Entries ({received.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('stock')}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              subView === 'stock' ? 'bg-white shadow-2xs text-[#2648E7]' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Site Stock ({inventory.length})
          </button>
        </div>

        {canSeeEntryAmounts && (
          <button
            type="button"
            onClick={() => navigate('/finance?tab=cashbook')}
            className="text-xs font-bold text-[#2648E7] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Wallet size={13} /> {canSeeFinance ? 'Open Finance Cashbook' : 'Open Daily Transactions'}
          </button>
        )}
      </div>

      {subView === 'entries' ? (
        <div className="space-y-3">
          {/* Searchbar + Unified Filter Button */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search material, vendor, challan #..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-8 py-2.5 bg-white border border-border rounded-xl text-xs focus:outline-none focus:border-[#2648E7]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors shrink-0 cursor-pointer ${
                  showFilters || activeFilterCount > 0
                    ? 'bg-[#2648E7] text-white border-[#2648E7] shadow-2xs'
                    : 'bg-white text-foreground border-border hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal size={14} />
                <span>Filter</span>
                {activeFilterCount > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                      showFilters || activeFilterCount > 0
                        ? 'bg-white text-[#2648E7]'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>

            {/* Active Filter Summary Chips (Visible when collapsed) */}
            {!showFilters && activeFilterCount > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {vendorFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setVendorFilter('ALL')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-[#2648E7] border border-blue-200 text-[11px] font-bold cursor-pointer"
                  >
                    <span>{vendors.find((v) => v.id === vendorFilter)?.name || 'Vendor'}</span>
                    <X size={11} />
                  </button>
                )}
                {paymentFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setPaymentFilter('ALL')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-[#2648E7] border border-blue-200 text-[11px] font-bold cursor-pointer"
                  >
                    <span>{paymentFilter === 'PAID' ? 'Paid' : 'Pending Due'}</span>
                    <X size={11} />
                  </button>
                )}
                {(fromDate || toDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-[#2648E7] border border-blue-200 text-[11px] font-bold cursor-pointer"
                  >
                    <span>
                      {fromDate || 'Start'} – {toDate || 'Now'}
                    </span>
                    <X size={11} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setVendorFilter('ALL');
                    setPaymentFilter('ALL');
                    setFromDate('');
                    setToDate('');
                  }}
                  className="text-[11px] font-bold text-muted-foreground hover:text-foreground px-1.5 py-1 cursor-pointer"
                >
                  Clear all
                </button>
              </div>
            )}

            {/* Collapsible Filter Panel */}
            {showFilters && (
              <div className="bg-white border border-border rounded-2xl p-4 shadow-md space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                      Vendor
                    </label>
                    <select
                      value={vendorFilter}
                      onChange={(e) => setVendorFilter(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-border rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:border-[#2648E7]"
                    >
                      <option value="ALL">All Vendors</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {canSeeEntryAmounts && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                        Payment Status
                      </label>
                      <div className="flex bg-slate-50 border border-border rounded-xl p-1 gap-1">
                        {(['ALL', 'PAID', 'DUE'] as const).map((pf) => (
                          <button
                            key={pf}
                            type="button"
                            onClick={() => setPaymentFilter(pf)}
                            className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              paymentFilter === pf
                                ? 'bg-[#2648E7] text-white shadow-2xs'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {pf === 'ALL' ? 'All' : pf === 'PAID' ? 'Paid' : 'Pending Due'}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <DateRangeFilter
                  fromDate={fromDate}
                  toDate={toDate}
                  onChange={(from, to) => {
                    setFromDate(from);
                    setToDate(to);
                  }}
                  label="Delivery Date"
                />

                <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={activeFilterCount === 0}
                    onClick={() => {
                      setVendorFilter('ALL');
                      setPaymentFilter('ALL');
                      setFromDate('');
                      setToDate('');
                    }}
                    className="text-xs font-bold text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                  >
                    Reset Filters
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFilters(false)}
                    className="px-4 py-1.5 rounded-xl bg-[#2648E7] text-white text-xs font-bold cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}
          </div>

          {filteredEntries.length === 0 ? (
            <div className="text-center text-muted-foreground py-10 bg-white rounded-2xl border border-border p-6">
              <Package size={32} className="mx-auto text-muted-foreground/40 mb-2" />
              <p className="font-bold text-sm text-foreground">
                {received.length === 0 ? 'No material entries yet' : 'No entries match your filters'}
              </p>
              <button
                type="button"
                onClick={received.length === 0 ? onOpenAddEntry : () => {
                  setSearchQuery('');
                  setVendorFilter('ALL');
                  setPaymentFilter('ALL');
                  setFromDate('');
                  setToDate('');
                }}
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#2648E7] text-white text-xs font-bold cursor-pointer"
              >
                {received.length === 0 ? <><Plus size={13} /> Add First Material</> : 'Clear Filters'}
              </button>
            </div>
          ) : (
            filteredEntries.map((r) => {
              const hasDue = (r.remainingDue || 0) > 0;
              return (
                <Card key={r.id} className="p-4 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`size-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          r.quality === 'GOOD'
                            ? 'bg-emerald-50'
                            : r.quality === 'PARTIAL'
                            ? 'bg-amber-50'
                            : 'bg-red-50'
                        }`}
                      >
                        {r.quality === 'REJECTED' ? (
                          <Archive size={18} className="text-red-500" />
                        ) : (
                          <CheckCircle2
                            size={18}
                            className={r.quality === 'PARTIAL' ? 'text-amber-600' : 'text-emerald-600'}
                          />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-sm text-foreground truncate">{r.name}</p>
                          {r.poNumber && (
                            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                              {r.poNumber}
                            </span>
                          )}
                          {r.challanNumber && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              Challan #{r.challanNumber}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground mt-1">
                          <span className="font-semibold text-foreground">{r.vendor}</span>
                          <span>·</span>
                          <span className="flex items-center gap-1 font-medium">
                            <Calendar size={11} />
                            {r.received}
                          </span>
                          {r.receivedTime && (
                            <span className="flex items-center gap-1 font-medium bg-muted/60 px-1.5 py-0.5 rounded text-[11px] text-foreground">
                              <Clock size={11} className="text-[#2648E7]" />
                              {r.receivedTime}
                            </span>
                          )}
                          {r.deliverySpeed === 'SLOW' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              Slow Delivery
                            </span>
                          )}
                          {r.deliverySpeed === 'DELAYED' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
                              Delayed
                            </span>
                          )}
                          {r.deliverySpeed === 'ON_TIME' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              On-Time
                            </span>
                          )}
                        </div>

                        {r.remarks && (
                          <p className="text-[11px] text-muted-foreground mt-1 line-clamp-1">
                            {r.remarks.replace(/\[(Time|Speed|Challan):[^\]]+\]/g, '').trim()}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Amount & Payment Status (shown on entries for Finance + Daily roles; overall Budget KPI strip remains Builder/Admin/Accountant only) */}
                    {canSeeEntryAmounts && (
                      <div className="flex items-center justify-between sm:flex-col sm:items-end gap-1.5 shrink-0">
                        <p className="text-sm font-black text-foreground tabular-nums">{r.amount || '₹0'}</p>
                        {hasDue ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                            Due: ₹{Math.round(r.remainingDue || 0).toLocaleString('en-IN')}
                          </span>
                        ) : r.quality !== 'REJECTED' ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Paid
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200">
                            REJECTED
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Line Items Pill Strip */}
                  {r.fullItems && r.fullItems.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {r.fullItems.map((it, i) => (
                        <span
                          key={i}
                          className="text-[11px] bg-slate-50 border border-slate-200/80 px-2.5 py-1 rounded-lg text-slate-700 font-medium"
                        >
                          <strong className="text-slate-900">{it.name}</strong>
                          {it.unit === 'lumpsum' && it.qty === 1
                            ? (canSeeEntryAmounts && (it.total || 0) > 0 ? ` · ₹${Math.round(it.total || 0).toLocaleString('en-IN')}` : '')
                            : ` · ${it.qty} ${it.unit}${canSeeEntryAmounts && (it.price || 0) > 0 ? ` × ₹${(it.price || 0).toLocaleString('en-IN')}` : ''}${canSeeEntryAmounts && (it.total || 0) > 0 ? ` · ₹${Math.round(it.total || 0).toLocaleString('en-IN')}` : ''}`}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Footer Actions */}
                  <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                        r.quality === 'GOOD'
                          ? 'text-emerald-700 bg-emerald-50'
                          : r.quality === 'PARTIAL'
                          ? 'text-amber-700 bg-amber-50'
                          : 'text-red-700 bg-red-50'
                      }`}
                    >
                      Quality: {r.quality}
                    </span>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {canSeeFinance && hasDue && r.dueId && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayDueTarget(r);
                            setPayAmount(String(Math.round(r.remainingDue || 0)));
                            setPayMethod('UPI');
                            setPayRef('');
                          }}
                          className="px-2.5 py-1 bg-[#2648E7] hover:opacity-90 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Wallet size={12} /> Pay Due
                        </button>
                      )}

                      {r.vendorId && (
                        <button
                          type="button"
                          onClick={() => onRateVendor(r.vendorId!, r.vendor)}
                          className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Star size={12} className="text-amber-500 fill-amber-500" /> Rate
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDownloadPDF(r)}
                        className="px-2.5 py-1 text-[#2648E7] hover:bg-blue-50 border border-blue-200/70 rounded-lg flex items-center gap-1 text-xs font-semibold cursor-pointer"
                      >
                        <Download size={12} /> PDF
                      </button>

                      {isAdmin && onEditEntry && (
                        <button
                          type="button"
                          onClick={() => onEditEntry(r)}
                          className="p-1.5 text-muted-foreground hover:text-[#2648E7] hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          title="Edit Material Entry"
                        >
                          <Pencil size={14} />
                        </button>
                      )}

                      {isAdmin && (
                        <button
                          type="button"
                          disabled={deletingId === r.id}
                          onClick={() => handleDeleteEntry(r)}
                          className="p-1.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                          title="Delete Material Entry"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      ) : (
        /* ─── SITE STOCK & USAGE VIEW ──────────────────────────────── */
        <div className="space-y-4">
          {inventory.length === 0 ? (
            <div className="text-center text-muted-foreground py-10 bg-white rounded-2xl border border-border">
              No stock recorded yet. Add a Material entry to populate site stock automatically.
            </div>
          ) : (
            <div className="space-y-2.5">
              {inventory.map((item) => {
                const avail = item.availableQuantity ?? 0;
                return (
                  <Card key={item.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-foreground truncate">{item.material}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Available: <strong className="text-foreground">{item.stock}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={avail <= 0}
                      onClick={() => {
                        setConsumeTarget(item);
                        setConsumeQty('');
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-[#2648E7] hover:text-white text-slate-800 transition-colors disabled:opacity-40 flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Minus size={12} /> Log Usage
                    </button>
                  </Card>
                );
              })}
            </div>
          )}

          {consumptionLogs.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Recent Site Usage
              </p>
              <div className="bg-white border border-border rounded-2xl divide-y divide-border overflow-hidden">
                {consumptionLogs.slice(0, 10).map((log) => (
                  <div key={log.id} className="px-4 py-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-foreground">{log.material}</p>
                      <p className="text-muted-foreground">{log.date} · {log.time}</p>
                    </div>
                    <span className="font-bold text-rose-600">-{log.qty}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── PAY VENDOR DUE MODAL ────────────────────────────────────── */}
      {payDueTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white w-full max-w-sm rounded-2xl border border-border shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-foreground">Settle Vendor Due</h3>
                <p className="text-[11px] text-muted-foreground">{payDueTarget.vendor}</p>
              </div>
              <button type="button" onClick={() => setPayDueTarget(null)} className="p-1 hover:bg-muted rounded-lg cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handlePayDueSubmit} className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">
                  Amount (₹) · Remaining ₹{Math.round(payDueTarget.remainingDue || 0).toLocaleString('en-IN')}
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  max={payDueTarget.remainingDue || undefined}
                  step="any"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-xl text-sm font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Mode</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-2.5 py-2 border border-border rounded-xl text-xs font-semibold bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CASH">Cash</option>
                    <option value="CHEQUE">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Reference</label>
                  <input
                    type="text"
                    placeholder="UTR / Ref #"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className="w-full px-2.5 py-2 border border-border rounded-xl text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayDueTarget(null)} className="px-3.5 py-2 text-xs font-bold text-muted-foreground hover:bg-muted rounded-xl cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paySaving}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#2648E7] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {paySaving ? 'Recording...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── CONSUME / USE MATERIAL MODAL ────────────────────────────── */}
      {consumeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white w-full max-w-sm rounded-2xl border border-border shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-foreground">Log Material Usage</h3>
                <p className="text-[11px] text-muted-foreground">
                  {consumeTarget.material} (Available: {consumeTarget.stock})
                </p>
              </div>
              <button type="button" onClick={() => setConsumeTarget(null)} className="p-1 hover:bg-muted rounded-lg cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleConsumeSubmit} className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">
                  Quantity Used ({consumeTarget.unit || 'units'})
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  max={consumeTarget.availableQuantity || undefined}
                  step="any"
                  value={consumeQty}
                  onChange={(e) => setConsumeQty(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 border border-border rounded-xl text-sm font-bold"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setConsumeTarget(null)} className="px-3.5 py-2 text-xs font-bold text-muted-foreground hover:bg-muted rounded-xl cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={consumeSaving}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#2648E7] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {consumeSaving ? 'Saving...' : 'Save Usage'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
