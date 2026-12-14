import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calculator, Plus, Trash2, ArrowUpRight, FileText, CheckCircle2, Save } from 'lucide-react';
import { apiClient } from '@/api/client';
import { useProject } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import { CURRENT_SOR_CATALOG } from '@/data/sorCatalog';
import { computeQuotationTotals } from '@/utils/quotationCalc';
import UnifiedDocumentEditorModal from '@/components/documents/UnifiedDocumentEditorModal';
import { mapQuotationToDocumentPayload } from '@/utils/documentMappers';
import type { ClientQuotation, QuotationItem } from '@/components/finance/QuotationsSection';

const QUOTATION_ROLES = ['BUILDER', 'ADMIN', 'ACCOUNTANT', 'PROJECT_MANAGER'];

export default function QuickQuotationEstimator() {
  const navigate = useNavigate();
  const { activeProjectId, activeProject } = useProject();
  const { user, hasPermission } = useAuth();

  const canAccess =
    QUOTATION_ROLES.includes(user?.role || '') || hasPermission('finance.create');

  const [clientName, setClientName] = useState('');
  const [selectedSorCode, setSelectedSorCode] = useState(CURRENT_SOR_CATALOG[7]?.sorCode || CURRENT_SOR_CATALOG[0]?.sorCode || '');
  const [items, setItems] = useState<QuotationItem[]>(() => {
    const starter = CURRENT_SOR_CATALOG[7] || CURRENT_SOR_CATALOG[0];
    return [
      {
        sor_code: starter?.sorCode || null,
        sor_rate: starter?.rate || null,
        category: starter?.category || null,
        description: starter?.description || 'Excavation / Civil Work',
        quantity: 10,
        unit: starter?.unit || 'cum',
        rate: starter?.rate || 0,
        amount: 10 * (starter?.rate || 0),
      },
    ];
  });
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FIXED'>('FIXED');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [taxRate, setTaxRate] = useState<number>(18);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedQuote, setSavedQuote] = useState<ClientQuotation | null>(null);
  const [openDocModal, setOpenDocModal] = useState(false);

  const totals = useMemo(
    () => computeQuotationTotals(items, discountType, discountValue, taxRate),
    [items, discountType, discountValue, taxRate]
  );

  if (!canAccess) return null;

  const handleAddSorLine = () => {
    const found = CURRENT_SOR_CATALOG.find((s) => s.sorCode === selectedSorCode);
    const nextItem: QuotationItem = found
      ? {
          sor_code: found.sorCode,
          sor_rate: found.rate,
          category: found.category,
          description: found.description,
          quantity: 1,
          unit: found.unit,
          rate: found.rate,
          amount: found.rate,
        }
      : {
          description: 'Custom Scope Item',
          quantity: 1,
          unit: 'nos',
          rate: 0,
          amount: 0,
        };
    setItems((prev) => [...prev, nextItem]);
    setSavedQuote(null);
  };

  const updateLine = (idx: number, patch: Partial<QuotationItem>) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const merged = { ...it, ...patch };
        merged.amount = (Number(merged.quantity) || 0) * (Number(merged.rate) || 0);
        return merged;
      })
    );
    setSavedQuote(null);
  };

  const removeLine = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setSavedQuote(null);
  };

  const handleSaveEstimate = async (openPreviewAfter = false) => {
    if (!clientName.trim()) {
      setError('Enter client or project owner name to save this estimate.');
      return;
    }
    if (items.every((i) => (Number(i.quantity) || 0) * (Number(i.rate) || 0) <= 0)) {
      setError('Enter quantity and rate greater than zero for at least one line.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      const res = await apiClient.post<ClientQuotation>('/finance/quotations', {
        project_id: activeProjectId || undefined,
        client_name: clientName.trim(),
        subject: activeProject?.name ? `${activeProject.name} — Quick Estimate` : 'Project Cost Estimate',
        status: 'DRAFT',
        items,
        discount_type: discountType,
        discount_value: Number(discountValue) || 0,
        tax_rate: Number(taxRate) || 0,
      });

      if (res.data) {
        setSavedQuote(res.data);
        if (openPreviewAfter) {
          setOpenDocModal(true);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save quotation estimate.');
    } finally {
      setSaving(false);
    }
  };

  const fmt = (v: number) =>
    `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  return (
    <div className="bg-white rounded-2xl border border-border shadow-xs p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/70">
        <div className="flex items-center gap-2">
          <Calculator size={16} className="text-[#2648E7]" />
          <h3 className="text-sm font-bold text-foreground">Quick Quotation Estimator</h3>
        </div>

        <button
          type="button"
          onClick={() => navigate('/finance?tab=quotations')}
          className="text-xs font-semibold text-[#2648E7] hover:underline flex items-center gap-1 cursor-pointer"
        >
          Open Full Editor <ArrowUpRight size={13} />
        </button>
      </div>

      {error && (
        <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {/* Compact Top Inputs */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div className="md:col-span-5">
          <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
            Client Name *
          </label>
          <input
            type="text"
            value={clientName}
            onChange={(e) => {
              setClientName(e.target.value);
              setSavedQuote(null);
            }}
            placeholder={activeProject?.name ? `Client for ${activeProject.name}` : 'e.g. Sharma Residency'}
            className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-border rounded-lg focus:bg-white focus:border-[#2648E7] outline-none"
          />
        </div>

        <div className="md:col-span-5">
          <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
            Add SOR Work Item
          </label>
          <select
            value={selectedSorCode}
            onChange={(e) => setSelectedSorCode(e.target.value)}
            className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-border rounded-lg focus:bg-white outline-none"
          >
            {CURRENT_SOR_CATALOG.slice(0, 35).map((item) => (
              <option key={item.sorCode} value={item.sorCode}>
                {item.sorCode} · {item.description.slice(0, 48)} (₹{item.rate}/{item.unit})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2 flex items-end">
          <button
            type="button"
            onClick={handleAddSorLine}
            className="w-full py-1.5 px-3 rounded-lg border border-border bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-foreground flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus size={13} /> Add Line
          </button>
        </div>
      </div>

      {/* Compact Estimator Lines */}
      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
        {items.map((item, idx) => (
          <div
            key={idx}
            className="grid grid-cols-12 gap-1.5 items-center bg-slate-50/70 border border-border/70 rounded-lg p-1.5 text-xs"
          >
            <input
              type="text"
              value={item.description}
              onChange={(e) => updateLine(idx, { description: e.target.value })}
              placeholder="Work description"
              className="col-span-12 sm:col-span-5 px-2 py-1 bg-white border border-border rounded text-xs outline-none"
            />
            <input
              type="number"
              min="0"
              step="any"
              value={item.quantity}
              onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })}
              placeholder="Qty"
              className="col-span-3 sm:col-span-2 px-2 py-1 bg-white border border-border rounded text-xs text-right font-semibold outline-none"
            />
            <input
              type="text"
              value={item.unit}
              onChange={(e) => updateLine(idx, { unit: e.target.value })}
              placeholder="Unit"
              className="col-span-3 sm:col-span-1 px-1.5 py-1 bg-white border border-border rounded text-xs text-center outline-none"
            />
            <input
              type="number"
              min="0"
              step="any"
              value={item.rate}
              onChange={(e) => updateLine(idx, { rate: Number(e.target.value) })}
              placeholder="Rate"
              className="col-span-3 sm:col-span-2 px-2 py-1 bg-white border border-border rounded text-xs text-right font-semibold outline-none"
            />
            <div className="col-span-2 sm:col-span-1 text-right font-bold text-slate-800 truncate text-[11px]">
              {fmt(item.amount)}
            </div>
            <div className="col-span-1 text-right">
              {items.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeLine(idx)}
                  className="p-1 text-slate-400 hover:text-red-500 rounded cursor-pointer"
                  title="Remove line"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Discount, Tax & Live Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border/70">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1">
            <span className="text-[11px] font-semibold text-muted-foreground">Disc:</span>
            <select
              value={discountType}
              onChange={(e) => {
                setDiscountType(e.target.value as any);
                setSavedQuote(null);
              }}
              className="px-1.5 py-1 bg-slate-50 border border-border rounded text-xs"
            >
              <option value="FIXED">₹</option>
              <option value="PERCENT">%</option>
            </select>
            <input
              type="number"
              min="0"
              value={discountValue}
              onChange={(e) => {
                setDiscountValue(Number(e.target.value) || 0);
                setSavedQuote(null);
              }}
              className="w-16 px-2 py-1 bg-slate-50 border border-border rounded text-xs text-right font-semibold"
            />
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[11px] font-semibold text-muted-foreground">GST:</span>
            <select
              value={taxRate}
              onChange={(e) => {
                setTaxRate(Number(e.target.value));
                setSavedQuote(null);
              }}
              className="px-2 py-1 bg-slate-50 border border-border rounded text-xs font-semibold"
            >
              <option value={0}>0%</option>
              <option value={5}>5%</option>
              <option value={12}>12%</option>
              <option value={18}>18%</option>
              <option value={28}>28%</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
          <div className="text-right">
            <p className="text-[10px] text-muted-foreground font-semibold">
              Sub: {fmt(totals.subtotal)} · Tax: {fmt(totals.taxAmount)}
            </p>
            <p className="text-base font-black text-foreground leading-tight">
              Est: {fmt(totals.grandTotal)}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleSaveEstimate(false)}
              disabled={saving}
              className="px-3 py-1.5 rounded-lg border border-border bg-white hover:bg-slate-50 text-xs font-bold text-foreground flex items-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <Save size={13} /> {saving ? 'Saving...' : 'Save Draft'}
            </button>
            <button
              type="button"
              onClick={() => (savedQuote ? setOpenDocModal(true) : handleSaveEstimate(true))}
              disabled={saving}
              className="px-3 py-1.5 rounded-lg bg-[#2648E7] hover:bg-[#1e3bbd] text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <FileText size={13} /> Preview / PDF
            </button>
          </div>
        </div>
      </div>

      {savedQuote && (
        <div className="flex items-center justify-between text-[11px] bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 text-emerald-800 font-semibold">
          <span className="flex items-center gap-1">
            <CheckCircle2 size={13} /> Saved {savedQuote.quotation_number} ({fmt(savedQuote.grand_total)})
          </span>
          <button
            type="button"
            onClick={() => navigate('/finance?tab=quotations')}
            className="text-[#2648E7] hover:underline cursor-pointer"
          >
            Edit in Full Quotation Manager
          </button>
        </div>
      )}

      {savedQuote && (
        <UnifiedDocumentEditorModal
          isOpen={openDocModal}
          onClose={() => setOpenDocModal(false)}
          docType="QUOTATION"
          entityId={savedQuote.id}
          title={`Quotation — ${savedQuote.quotation_number}`}
          payload={mapQuotationToDocumentPayload(savedQuote)}
        />
      )}
    </div>
  );
}
