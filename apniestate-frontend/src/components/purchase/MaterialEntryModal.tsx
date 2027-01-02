import React, { useState, useEffect, useMemo } from 'react';
import { X, Plus, Trash2, Building2, Wallet, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  purchaseApi,
  type PurchaseSummaryResponse,
  type VendorSummary,
  type MaterialCatalogEntry,
  type ReceivedSummary,
} from '@/api/purchase';
import { apiClient } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { canManageDailyFinance, canViewCriticalFinance } from '@/utils/rbac';
import { COMMON_MATERIAL_SUGGESTIONS } from '@/data/sorCatalog';
import ChallanCameraUpload from '@/components/shared/ChallanCameraUpload';
import { uploadFileSmart } from '@/utils/fileUpload';

interface MaterialRow {
  materialName: string;
  quantity: string;
  unit: string;
  rate: string;
  total: string;
  entryMode: 'auto' | 'total';
  rejectedQty?: string;
}

interface MaterialEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  projectId: string;
  data: PurchaseSummaryResponse | null;
  initialVendorId?: string | null;
  editingEntry?: ReceivedSummary | null;
}

const STANDARD_UNITS = [
  'bags',
  'kg',
  'Tonnes',
  'cum',
  'Cft',
  'sqft',
  'sqm',
  'Running meter',
  'nos',
  'Ltr',
  'box',
  'roll',
  'set',
  'lumpsum',
];

function formatNum(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '';
  const rounded = Math.round(val * 100) / 100;
  return String(rounded);
}

function getLocalTodayDate(): string {
  return new Date().toLocaleDateString('en-CA');
}

const EMPTY_ROW = (): MaterialRow => ({
  materialName: '',
  quantity: '',
  unit: 'bags',
  rate: '',
  total: '',
  entryMode: 'auto',
});

export default function MaterialEntryModal({
  isOpen,
  onClose,
  onSuccess,
  projectId,
  data,
  initialVendorId,
  editingEntry,
}: MaterialEntryModalProps) {
  const { user } = useAuth();
  const canSeeBudget = canViewCriticalFinance(user);
  const canAttachAmount = canManageDailyFinance(user);
  const vendors: VendorSummary[] = data?.vendors || [];
  const catalog: MaterialCatalogEntry[] = data?.materials_catalog || [];

  const [vendorMode, setVendorMode] = useState<'existing' | 'new'>('existing');
  const [vendorId, setVendorId] = useState<string>('');
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorPhone, setNewVendorPhone] = useState('');
  const [newVendorCategory, setNewVendorCategory] = useState('Suppliers');

  const [rows, setRows] = useState<MaterialRow[]>([EMPTY_ROW()]);

  const [paymentMode, setPaymentMode] = useState<'PAID' | 'PARTIAL' | 'CREDIT'>('PAID');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'BANK_TRANSFER' | 'CASH' | 'CHEQUE'>('UPI');
  const [dueDate, setDueDate] = useState('');

  const [challanNumber, setChallanNumber] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(getLocalTodayDate);
  const [deliverySpeed, setDeliverySpeed] = useState<'ON_TIME' | 'SLOW' | 'DELAYED'>('ON_TIME');
  const [quality, setQuality] = useState<'GOOD' | 'PARTIAL' | 'REJECTED'>('GOOD');
  const [remarks, setRemarks] = useState('');
  const [billFile, setBillFile] = useState<File | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const materialSuggestions = useMemo(() => {
    const map = new Map<string, { name: string; unit: string; rate: number }>();
    catalog.forEach((c) => {
      map.set(c.name.toLowerCase(), { name: c.name, unit: c.unit, rate: c.lastRate });
    });
    COMMON_MATERIAL_SUGGESTIONS.forEach((s) => {
      if (!map.has(s.name.toLowerCase())) {
        map.set(s.name.toLowerCase(), { name: s.name, unit: s.unit, rate: s.typicalRate });
      }
    });
    return Array.from(map.values());
  }, [catalog]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setBillFile(null);
    setNewVendorName('');
    setNewVendorPhone('');
    setNewVendorCategory('Suppliers');

    if (editingEntry) {
      const mappedRows: MaterialRow[] =
        editingEntry.fullItems && editingEntry.fullItems.length > 0
          ? editingEntry.fullItems.map((it) => {
              const q = Number(it.qty) || 0;
              const p = Number(it.price) || 0;
              const t = Number(it.total) || 0;
              const isLumpsum = it.unit === 'lumpsum' && q === 1;
              return {
                materialName: it.name,
                quantity: isLumpsum ? '' : q > 0 ? String(q) : '',
                unit: it.unit || 'bags',
                rate: p > 0 && !isLumpsum ? String(p) : '',
                total: t > 0 ? String(t) : '',
                entryMode: p > 0 && !isLumpsum ? 'auto' : 'total',
              };
            })
          : [EMPTY_ROW()];
      setRows(mappedRows);

      const mode = (editingEntry.paymentMode as 'PAID' | 'PARTIAL' | 'CREDIT') || 'PAID';
      setPaymentMode(['PAID', 'PARTIAL', 'CREDIT'].includes(mode) ? mode : 'PAID');
      setPaidAmount(mode === 'PARTIAL' && editingEntry.paidAmount ? String(editingEntry.paidAmount) : '');
      const meth = (editingEntry.paymentMethod as any) || 'UPI';
      setPaymentMethod(['UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE'].includes(meth) ? meth : 'UPI');
      setDueDate('');
      setChallanNumber(editingEntry.challanNumber || '');
      setDeliveryDate(editingEntry.deliveryDateRaw || getLocalTodayDate());
      setDeliverySpeed((editingEntry.deliverySpeed as any) || 'ON_TIME');
      setQuality((editingEntry.quality as any) || 'GOOD');
      setRemarks(
        (editingEntry.remarks || '').replace(/\[(Time|Speed|Challan):[^\]]+\]/g, '').trim()
      );
      if (editingEntry.vendorId && vendors.some((v) => v.id === editingEntry.vendorId)) {
        setVendorMode('existing');
        setVendorId(editingEntry.vendorId);
      } else {
        setVendorMode('existing');
        setVendorId('');
      }
      return;
    }

    setRows([EMPTY_ROW()]);
    setPaymentMode('PAID');
    setPaidAmount('');
    setPaymentMethod('UPI');
    setDueDate('');
    setChallanNumber('');
    setDeliveryDate(getLocalTodayDate());
    setDeliverySpeed('ON_TIME');
    setQuality('GOOD');
    setRemarks('');

    if (initialVendorId && vendors.some((v) => v.id === initialVendorId)) {
      setVendorMode('existing');
      setVendorId(initialVendorId);
    } else if (vendors.length > 0) {
      setVendorMode('existing');
      setVendorId(vendors[0].id);
    } else {
      setVendorMode('existing');
      setVendorId('');
    }
  }, [isOpen, initialVendorId, vendors.length, editingEntry]);

  if (!isOpen) return null;

  const getRowAcceptedTotal = (r: MaterialRow): number => {
    if (quality === 'REJECTED') return 0;
    const rawQty = Math.max(0, Number(r.quantity) || 0);
    const rawRate = Math.max(0, Number(r.rate) || 0);
    const hasExplicitTotal = r.total.trim() !== '' && !isNaN(Number(r.total));
    const fullTotal = hasExplicitTotal
      ? Math.max(0, Number(r.total) || 0)
      : (rawQty > 0 ? rawQty * rawRate : 0);

    if (quality === 'PARTIAL' && rawQty > 0) {
      const rej = Math.max(0, Math.min(rawQty, Number(r.rejectedQty) || 0));
      const acc = Math.max(0, rawQty - rej);
      return rawQty > 0 ? Math.round((fullTotal * (acc / rawQty)) * 100) / 100 : fullTotal;
    }
    return fullTotal;
  };

  const entryTotal = rows.reduce((sum, r) => sum + getRowAcceptedTotal(r), 0);

  const budgetInfo = data?.materials_budget;
  const projectedSpent = (budgetInfo?.spent || 0) + entryTotal;
  const exceedsBudget = Boolean(
    budgetInfo?.configured && budgetInfo.allocated > 0 && projectedSpent > budgetInfo.allocated
  );

  const handleRowChange = (idx: number, field: keyof MaterialRow, value: string) => {
    setRows((prev) => {
      const next = [...prev];
      const updated: MaterialRow = { ...next[idx], [field]: value };

      if (field === 'materialName') {
        const match = materialSuggestions.find(
          (m) => m.name.toLowerCase() === value.trim().toLowerCase()
        );
        if (match) {
          updated.unit = match.unit;
          if (!updated.rate && updated.entryMode !== 'total' && match.rate > 0) {
            updated.rate = String(match.rate);
            const q = Number(updated.quantity) || 0;
            if (q > 0) updated.total = formatNum(q * match.rate);
          }
        }
      } else if (field === 'quantity') {
        const q = Math.max(0, Number(value) || 0);
        if (updated.entryMode === 'auto') {
          const r = Math.max(0, Number(updated.rate) || 0);
          updated.total = q > 0 && r > 0 ? formatNum(q * r) : '';
        }
      } else if (field === 'rate') {
        updated.entryMode = 'auto';
        const q = Math.max(0, Number(updated.quantity) || 0);
        const r = Math.max(0, Number(value) || 0);
        if (q > 0 && value.trim() !== '') {
          updated.total = formatNum(q * r);
        } else if (value.trim() === '' && q > 0) {
          updated.total = '';
        }
      } else if (field === 'total') {
        updated.entryMode = value.trim() === '' ? 'auto' : 'total';
        if (value.trim() !== '') {
          updated.rate = '';
          if (!(Number(updated.quantity) > 0) && updated.unit === 'bags') {
            updated.unit = 'lumpsum';
          }
        }
      }

      next[idx] = updated;
      return next;
    });
  };

  const addRow = () => {
    setRows((prev) => [...prev, EMPTY_ROW()]);
  };

  const removeRow = (idx: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const validRows = rows.filter((r) => r.materialName.trim().length > 0);
    if (validRows.length === 0) {
      setErrorMsg('Enter at least one material name.');
      return;
    }

    if (paymentMode === 'PARTIAL' && entryTotal > 0) {
      const paidNum = Number(paidAmount) || 0;
      if (paidNum <= 0 || paidNum >= entryTotal) {
        setErrorMsg('For Part Paid, enter an amount greater than 0 and less than the total.');
        return;
      }
    }

    setSaving(true);
    try {
      let billUrl: string | undefined;
      let billFileName: string | undefined;
      let billMimeType: string | undefined;
      if (billFile) {
        const uploaded = await uploadFileSmart(billFile, { scope: 'materials' });
        billUrl = uploaded.secureUrl;
        billFileName = uploaded.fileName;
        billMimeType = uploaded.mimeType;
      }

      const now = new Date();
      const actionPayload = {
        ...(editingEntry ? { grnId: editingEntry.id } : {}),
        projectId,
        vendorId: vendorMode === 'existing' && vendorId ? vendorId : undefined,
        quickVendor:
          vendorMode === 'new' && newVendorName.trim()
            ? {
                name: newVendorName.trim(),
                phone: newVendorPhone.trim() || undefined,
                category: newVendorCategory,
              }
            : undefined,
        items: validRows.map((r) => {
          const hasTotal = canAttachAmount && r.total.trim() !== '' && !isNaN(Number(r.total));
          const parsedTotal = hasTotal ? Math.max(0, Number(r.total) || 0) : undefined;
          const parsedQty = Number(r.quantity) || 0;
          const parsedRate = canAttachAmount ? Number(r.rate) || 0 : 0;
          return {
            materialName: r.materialName.trim(),
            quantity: parsedQty > 0 ? parsedQty : undefined,
            unit: r.unit,
            rate: parsedRate > 0 ? parsedRate : undefined,
            totalAmount: parsedTotal,
            rejectedQty: Number(r.rejectedQty) || 0,
          };
        }),
        paymentMode: canAttachAmount ? paymentMode : 'CREDIT',
        paidAmount: canAttachAmount && paymentMode === 'PARTIAL' ? Number(paidAmount) : undefined,
        paymentMethod,
        dueDate: canAttachAmount && dueDate ? dueDate : undefined,
        challanNumber: challanNumber.trim() || undefined,
        deliveryDate,
        deliveryTime: now.toTimeString().slice(0, 5),
        deliveryTimestampIso: now.toISOString(),
        deliverySpeed,
        quality,
        remarks: remarks.trim() || undefined,
        ...(billUrl ? { billUrl, billFileName, billMimeType } : {}),
      };

      await purchaseApi.performAction(
        editingEntry ? 'UPDATE_MATERIAL_ENTRY' : 'DIRECT_MATERIAL_ENTRY',
        actionPayload
      );

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save material entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 backdrop-blur-xs">
      <div className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <h2 className="text-base sm:text-lg font-bold text-slate-900" style={{ fontFamily: 'var(--font-display)' }}>
            {editingEntry ? 'Edit Material Entry' : 'Add Material Entry'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="size-8 rounded-full bg-slate-200/70 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold rounded-xl">
              {errorMsg}
            </div>
          )}

          {/* 1. Vendor (Optional) */}
          <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Building2 size={14} className="text-[#2648E7]" />
                <span>Vendor (Optional)</span>
              </label>
              <div className="inline-flex bg-white border border-slate-200 p-0.5 rounded-lg text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setVendorMode('existing')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    vendorMode === 'existing' ? 'bg-[#2648E7] text-white' : 'text-slate-600'
                  }`}
                >
                  Select
                </button>
                <button
                  type="button"
                  onClick={() => setVendorMode('new')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    vendorMode === 'new' ? 'bg-[#2648E7] text-white' : 'text-slate-600'
                  }`}
                >
                  + New
                </button>
              </div>
            </div>

            {vendorMode === 'existing' ? (
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#2648E7]"
              >
                <option value="">Direct Purchase (No Vendor)</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.category || 'Supplier'})
                  </option>
                ))}
              </select>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  placeholder="Vendor name (optional)"
                  value={newVendorName}
                  onChange={(e) => setNewVendorName(e.target.value)}
                  className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                />
                <input
                  type="tel"
                  placeholder="Phone (optional)"
                  value={newVendorPhone}
                  onChange={(e) => setNewVendorPhone(e.target.value)}
                  className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900"
                />
                <select
                  value={newVendorCategory}
                  onChange={(e) => setNewVendorCategory(e.target.value)}
                  className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                >
                  <option value="Suppliers">Suppliers</option>
                  <option value="Logistics">Logistics</option>
                  <option value="Services">Services</option>
                  <option value="Consultants">Consultants</option>
                </select>
              </div>
            )}
          </div>

          {/* 2. Materials List (Qty+Rate or Direct Total — Everything Optional) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Materials ({rows.length})
              </label>
              <button
                type="button"
                onClick={addRow}
                className="text-xs font-bold text-[#2648E7] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} /> Add Item
              </button>
            </div>

            <datalist id="material-entry-suggestions">
              {materialSuggestions.map((m) => (
                <option key={m.name} value={m.name} />
              ))}
            </datalist>

            <div className="space-y-2.5">
              {rows.map((row, idx) => {
                const qtyNum = Number(row.quantity) || 0;
                const totalNum = Number(row.total) || 0;
                const derivedRateHint =
                  row.entryMode === 'total' && qtyNum > 0 && totalNum > 0 && !row.rate
                    ? `~${(Math.round((totalNum / qtyNum) * 100) / 100).toLocaleString('en-IN')}`
                    : 'Optional';

                return (
                  <div key={idx} className="p-3 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-slate-400">ITEM #{idx + 1}</span>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          aria-label="Remove item"
                          className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      list="material-entry-suggestions"
                      required
                      placeholder="Material name (e.g. Cement, Sand, Steel)"
                      value={row.materialName}
                      onChange={(e) => handleRowChange(idx, 'materialName', e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#2648E7]"
                    />

                    <div className={`grid grid-cols-2 ${canAttachAmount ? 'sm:grid-cols-4' : 'sm:grid-cols-2'} gap-2 items-center`}>
                      <div>
                        <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Qty</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Optional"
                          value={row.quantity}
                          onChange={(e) => handleRowChange(idx, 'quantity', e.target.value)}
                          className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Unit</label>
                        <select
                          value={row.unit}
                          onChange={(e) => handleRowChange(idx, 'unit', e.target.value)}
                          className="w-full px-2 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900"
                        >
                          {STANDARD_UNITS.map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                      {canAttachAmount && (
                        <>
                          <div>
                            <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Rate (₹)</label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              placeholder={derivedRateHint}
                              value={row.rate}
                              onChange={(e) => handleRowChange(idx, 'rate', e.target.value)}
                              className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[9px] font-bold uppercase text-slate-500 mb-0.5">Total Amount (₹)</label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0"
                              value={row.total}
                              onChange={(e) => handleRowChange(idx, 'total', e.target.value)}
                              className="w-full px-2.5 py-2 bg-white border border-blue-200 rounded-xl text-xs font-extrabold text-[#2648E7] focus:outline-none focus:border-[#2648E7]"
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {quality === 'PARTIAL' && qtyNum > 0 && (
                      <div className="flex items-center gap-2 pt-1">
                        <label className="text-[11px] font-semibold text-amber-800">Rejected Qty:</label>
                        <input
                          type="number"
                          min="0"
                          max={qtyNum}
                          step="any"
                          placeholder="0"
                          value={row.rejectedQty || ''}
                          onChange={(e) => handleRowChange(idx, 'rejectedQty', e.target.value)}
                          className="w-24 px-2 py-1 bg-amber-50 border border-amber-200 rounded-lg text-xs font-bold text-amber-900"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Payment (overall budget hint visible to overall finance roles only) */}
          {canAttachAmount && (
          <div className="p-3.5 rounded-2xl border border-blue-200/80 bg-blue-50/40 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Wallet size={14} className="text-[#2648E7]" />
                <span>Payment</span>
              </div>
              <span className="text-sm font-black text-[#2648E7] tabular-nums">
                Total: ₹{entryTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </span>
            </div>

            {canSeeBudget && budgetInfo?.configured && entryTotal > 0 && (
              <div
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[11px] font-semibold border ${
                  exceedsBudget
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {exceedsBudget ? (
                  <>
                    <AlertTriangle size={14} className="shrink-0" />
                    <span>
                      Exceeds Materials Budget by ₹{Math.round(projectedSpent - budgetInfo.allocated).toLocaleString('en-IN')}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} className="shrink-0" />
                    <span>
                      Remaining Materials Budget: ₹{Math.max(0, Math.round(budgetInfo.allocated - projectedSpent)).toLocaleString('en-IN')}
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'PAID', label: 'Paid Now' },
                  { id: 'PARTIAL', label: 'Part Paid' },
                  { id: 'CREDIT', label: 'On Credit' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPaymentMode(opt.id)}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    paymentMode === opt.id
                      ? 'bg-[#2648E7] text-white border-[#2648E7]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {paymentMode === 'PARTIAL' && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Paid Today (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  />
                </div>
              )}

              {(paymentMode === 'PAID' || paymentMode === 'PARTIAL') && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Mode
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as any)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                  >
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer / NEFT</option>
                    <option value="CASH">Cash</option>
                    <option value="CHEQUE">Cheque</option>
                  </select>
                </div>
              )}

              {(paymentMode === 'CREDIT' || paymentMode === 'PARTIAL') && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Due Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900"
                  />
                </div>
              )}
            </div>
          </div>
          )}

          {/* 4. Challan & Date (Optional) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Challan #</label>
              <input
                type="text"
                placeholder="Optional"
                value={challanNumber}
                onChange={(e) => setChallanNumber(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Date</label>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Quality</label>
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as any)}
                className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
              >
                <option value="GOOD">Good</option>
                <option value="PARTIAL">Partial Defect</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Delivery</label>
              <select
                value={deliverySpeed}
                onChange={(e) => setDeliverySpeed(e.target.value as any)}
                className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
              >
                <option value="ON_TIME">On-Time</option>
                <option value="SLOW">Slow</option>
                <option value="DELAYED">Delayed</option>
              </select>
            </div>
          </div>

          <input
            type="text"
            placeholder="Note (optional)"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800"
          />

          <ChallanCameraUpload
            label="Bill Photo (Optional)"
            value={billFile}
            currentUrl={editingEntry?.billUrl || null}
            onChange={(file) => setBillFile(file)}
          />

          <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-bold text-white bg-[#2648E7] hover:opacity-95 rounded-xl shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Material Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
