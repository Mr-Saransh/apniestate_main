import React, { useState, useEffect, useMemo } from 'react';
import { X, Plus, Trash2, Building2, Wallet, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  purchaseApi,
  type PurchaseSummaryResponse,
  type VendorSummary,
  type MaterialCatalogEntry,
} from '@/api/purchase';
import { COMMON_MATERIAL_SUGGESTIONS } from '@/data/sorCatalog';
import ChallanCameraUpload from '@/components/shared/ChallanCameraUpload';

interface MaterialRow {
  materialName: string;
  quantity: string;
  unit: string;
  rate: string;
  rejectedQty?: string;
}

interface MaterialEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  projectId: string;
  data: PurchaseSummaryResponse | null;
  initialVendorId?: string | null;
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

export default function MaterialEntryModal({
  isOpen,
  onClose,
  onSuccess,
  projectId,
  data,
  initialVendorId,
}: MaterialEntryModalProps) {
  const vendors: VendorSummary[] = data?.vendors || [];
  const catalog: MaterialCatalogEntry[] = data?.materials_catalog || [];

  const [vendorMode, setVendorMode] = useState<'existing' | 'new'>('existing');
  const [vendorId, setVendorId] = useState<string>('');
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorPhone, setNewVendorPhone] = useState('');
  const [newVendorCategory, setNewVendorCategory] = useState('Suppliers');

  const [rows, setRows] = useState<MaterialRow[]>([
    { materialName: '', quantity: '', unit: 'bags', rate: '' },
  ]);

  const [paymentMode, setPaymentMode] = useState<'PAID' | 'PARTIAL' | 'CREDIT'>('PAID');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'BANK_TRANSFER' | 'CASH' | 'CHEQUE'>('UPI');
  const [dueDate, setDueDate] = useState('');

  const [challanNumber, setChallanNumber] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(new Date().toISOString().slice(0, 10));
  const [deliverySpeed, setDeliverySpeed] = useState<'ON_TIME' | 'SLOW' | 'DELAYED'>('ON_TIME');
  const [quality, setQuality] = useState<'GOOD' | 'PARTIAL' | 'REJECTED'>('GOOD');
  const [remarks, setRemarks] = useState('');
  const [billFile, setBillFile] = useState<File | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Build merged suggestion list (project/company catalog first, then standard construction materials)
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
    setRows([{ materialName: '', quantity: '', unit: 'bags', rate: '' }]);
    setPaymentMode('PAID');
    setPaidAmount('');
    setPaymentMethod('UPI');
    setDueDate('');
    setChallanNumber('');
    setDeliveryDate(new Date().toISOString().slice(0, 10));
    setDeliverySpeed('ON_TIME');
    setQuality('GOOD');
    setRemarks('');
    setBillFile(null);
    setNewVendorName('');
    setNewVendorPhone('');
    setNewVendorCategory('Suppliers');

    if (initialVendorId && vendors.some((v) => v.id === initialVendorId)) {
      setVendorMode('existing');
      setVendorId(initialVendorId);
    } else if (vendors.length > 0) {
      setVendorMode('existing');
      setVendorId(vendors[0].id);
    } else {
      setVendorMode('new');
      setVendorId('');
    }
  }, [isOpen, initialVendorId, vendors.length]);

  if (!isOpen) return null;

  const entryTotal = rows.reduce((sum, r) => {
    const qty = Math.max(0, Number(r.quantity) || 0);
    const rej = quality === 'PARTIAL' ? Math.max(0, Math.min(qty, Number(r.rejectedQty) || 0)) : quality === 'REJECTED' ? qty : 0;
    const accepted = Math.max(0, qty - rej);
    const rate = Math.max(0, Number(r.rate) || 0);
    return sum + accepted * rate;
  }, 0);

  const budgetInfo = data?.materials_budget;
  const projectedSpent = (budgetInfo?.spent || 0) + entryTotal;
  const exceedsBudget = Boolean(
    budgetInfo?.configured && budgetInfo.allocated > 0 && projectedSpent > budgetInfo.allocated
  );

  const handleRowChange = (idx: number, field: keyof MaterialRow, value: string) => {
    setRows((prev) => {
      const next = [...prev];
      const updated = { ...next[idx], [field]: value };

      // Auto-populate unit and typical/last rate when selecting a known material name
      if (field === 'materialName') {
        const match = materialSuggestions.find(
          (m) => m.name.toLowerCase() === value.trim().toLowerCase()
        );
        if (match) {
          updated.unit = match.unit;
          if (!updated.rate && match.rate > 0) {
            updated.rate = String(match.rate);
          }
        }
      }

      next[idx] = updated;
      return next;
    });
  };

  const addRow = () => {
    setRows((prev) => [...prev, { materialName: '', quantity: '', unit: 'bags', rate: '' }]);
  };

  const removeRow = (idx: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const validRows = rows.filter(
      (r) => r.materialName.trim() && Number(r.quantity) > 0
    );
    if (validRows.length === 0) {
      setErrorMsg('Enter at least one material name and quantity greater than 0.');
      return;
    }

    if (vendorMode === 'new' && !newVendorName.trim()) {
      setErrorMsg('Please enter the new vendor name.');
      return;
    }

    if (paymentMode === 'PARTIAL') {
      const paidNum = Number(paidAmount) || 0;
      if (paidNum <= 0 || paidNum >= entryTotal) {
        setErrorMsg('For Partial Payment, enter an amount greater than 0 and less than the total.');
        return;
      }
    }

    setSaving(true);
    try {
      let billUrl: string | undefined;
      if (billFile) {
        const uploadData = new FormData();
        uploadData.append('file', billFile);
        const token = localStorage.getItem('access_token') || localStorage.getItem('token');
        const API_BASE = import.meta.env.VITE_API_URL || '/api';
        const uploadRes = await fetch(`${API_BASE}/cloudinary/upload`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: uploadData,
        });
        if (!uploadRes.ok) throw new Error('Failed to upload bill photo');
        const cloudJson = await uploadRes.json();
        billUrl = cloudJson.result?.secure_url;
      }

      const now = new Date();
      await purchaseApi.performAction('DIRECT_MATERIAL_ENTRY', {
        projectId,
        vendorId: vendorMode === 'existing' ? vendorId : undefined,
        quickVendor:
          vendorMode === 'new'
            ? {
                name: newVendorName.trim(),
                phone: newVendorPhone.trim() || undefined,
                category: newVendorCategory,
              }
            : undefined,
        items: validRows.map((r) => ({
          materialName: r.materialName.trim(),
          quantity: Number(r.quantity),
          unit: r.unit,
          rate: Number(r.rate) || 0,
          rejectedQty: Number(r.rejectedQty) || 0,
        })),
        paymentMode,
        paidAmount: paymentMode === 'PARTIAL' ? Number(paidAmount) : undefined,
        paymentMethod,
        dueDate: dueDate || undefined,
        challanNumber: challanNumber.trim() || undefined,
        deliveryDate,
        deliveryTime: now.toTimeString().slice(0, 5),
        deliverySpeed,
        quality,
        remarks: remarks.trim() || undefined,
        billUrl,
      });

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
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900" style={{ fontFamily: 'var(--font-display)' }}>
              Add Material Entry
            </h2>
            <p className="text-[11px] text-slate-500">
              Updates site stock, vendor ledger, budget & cashbook automatically
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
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

          {/* 1. Vendor Connection */}
          <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Building2 size={14} className="text-[#2648E7]" />
                <span>Vendor / Supplier</span>
              </label>
              <div className="inline-flex bg-white border border-slate-200 p-0.5 rounded-lg text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setVendorMode('existing')}
                  disabled={vendors.length === 0}
                  className={`px-2.5 py-1 rounded-md cursor-pointer disabled:opacity-40 ${
                    vendorMode === 'existing' ? 'bg-[#2648E7] text-white' : 'text-slate-600'
                  }`}
                >
                  Select Saved
                </button>
                <button
                  type="button"
                  onClick={() => setVendorMode('new')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    vendorMode === 'new' ? 'bg-[#2648E7] text-white' : 'text-slate-600'
                  }`}
                >
                  + New Vendor
                </button>
              </div>
            </div>

            {vendorMode === 'existing' ? (
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#2648E7]"
              >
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
                  required
                  placeholder="Vendor Name *"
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

          {/* 2. Materials List (With Autocomplete) */}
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
                <Plus size={13} /> Add Another Material
              </button>
            </div>

            <datalist id="material-entry-suggestions">
              {materialSuggestions.map((m) => (
                <option key={m.name} value={m.name} />
              ))}
            </datalist>

            <div className="space-y-2.5">
              {rows.map((row, idx) => {
                const lineTotal = (Number(row.quantity) || 0) * (Number(row.rate) || 0);
                return (
                  <div key={idx} className="p-3 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-slate-400">MATERIAL #{idx + 1}</span>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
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
                      placeholder="Type or select material (e.g. OPC 53 Cement, TMT 12mm, River Sand)"
                      value={row.materialName}
                      onChange={(e) => handleRowChange(idx, 'materialName', e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#2648E7]"
                    />

                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 items-center">
                      <div>
                        <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Qty *</label>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          required
                          placeholder="0"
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
                      <div>
                        <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Rate (₹) *</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required
                          placeholder="0"
                          value={row.rate}
                          onChange={(e) => handleRowChange(idx, 'rate', e.target.value)}
                          className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                        />
                      </div>
                      <div className="col-span-3 sm:col-span-1 text-right">
                        <span className="block text-[9px] font-bold uppercase text-slate-400">Line Total</span>
                        <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                          ₹{lineTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>

                    {quality === 'PARTIAL' && (
                      <div className="flex items-center gap-2 pt-1">
                        <label className="text-[11px] font-semibold text-amber-800">Rejected Qty:</label>
                        <input
                          type="number"
                          min="0"
                          max={Number(row.quantity) || undefined}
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

          {/* 3. Finance & Budget Impact + Payment Mode */}
          <div className="p-3.5 rounded-2xl border border-blue-200/80 bg-blue-50/40 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Wallet size={14} className="text-[#2648E7]" />
                <span>Payment & Finance Sync</span>
              </div>
              <span className="text-sm font-black text-[#2648E7] tabular-nums">
                Total: ₹{entryTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </span>
            </div>

            {budgetInfo?.configured && entryTotal > 0 && (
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
                      Within Materials Budget (₹{Math.max(0, Math.round(budgetInfo.allocated - projectedSpent)).toLocaleString('en-IN')} remaining after entry)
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
                  { id: 'CREDIT', label: 'On Credit (Due)' },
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
                    Paid Amount Today (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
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
                    Payment Mode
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
                    Payment Due Date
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

          {/* 4. Challan & Delivery Inspection */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Challan / Bill #</label>
              <input
                type="text"
                placeholder="e.g. CH-408"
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
            placeholder="Optional site note or unloading remarks..."
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800"
          />

          <ChallanCameraUpload
            label="Challan / Bill Photo (Optional)"
            helperText="Attaches bill image to Material Receipt PDF"
            value={billFile}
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
              {saving ? 'Saving Entry...' : 'Save Material Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
