import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useProject } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import { canViewCriticalFinance } from '@/utils/rbac';
import {
  ShoppingCart,
  Plus,
  Package,
  Truck,
  FileText,
  Star,
  X,
  CheckCircle2,
} from 'lucide-react';
import { purchaseApi, type PurchaseSummaryResponse, type ReceivedSummary } from '@/api/purchase';
import { vendorsApi } from '@/api/vendors';
import MaterialsTab from '@/components/purchase/MaterialsTab';
import MaterialEntryModal from '@/components/purchase/MaterialEntryModal';
import VendorsPage from './VendorsPage';
import QuotationsSection from '@/components/finance/QuotationsSection';

type PurchaseTab = 'materials' | 'vendors' | 'quotations';

const PURCHASE_TABS: { id: PurchaseTab; label: string; icon: React.ReactNode }[] = [
  { id: 'materials', label: 'Materials', icon: <Package size={14} /> },
  { id: 'vendors', label: 'Vendors', icon: <Truck size={14} /> },
  { id: 'quotations', label: 'Quotations', icon: <FileText size={14} /> },
];

function normalizeTab(raw: string | null): PurchaseTab {
  if (raw === 'vendors') return 'vendors';
  if (raw === 'quotations') return 'quotations';
  return 'materials';
}

export default function PurchaseWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeProject, activeProjectId, loading: projectLoading } = useProject();
  const { user } = useAuth();
  const canSeeFinance = canViewCriticalFinance(user);
  const visibleTabs = canSeeFinance
    ? PURCHASE_TABS
    : PURCHASE_TABS.filter((t) => t.id !== 'quotations');
  const rawTab = normalizeTab(searchParams.get('tab'));
  const tab: PurchaseTab = !canSeeFinance && rawTab === 'quotations' ? 'materials' : rawTab;

  const [data, setData] = useState<PurchaseSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ReceivedSummary | null>(null);
  const [prefillVendorId, setPrefillVendorId] = useState<string | null>(null);
  const [vendorCreateTrigger, setVendorCreateTrigger] = useState(0);
  const [quoteCreateTrigger, setQuoteCreateTrigger] = useState(0);

  // Quick Rate Vendor modal state
  const [rateVendorTarget, setRateVendorTarget] = useState<{ id: string; name: string } | null>(null);
  const [vendorRatingScore, setVendorRatingScore] = useState(5);
  const [vendorRatingHover, setVendorRatingHover] = useState(0);
  const [vendorRatingComment, setVendorRatingComment] = useState('');
  const [selectedRatingTags, setSelectedRatingTags] = useState<string[]>([]);
  const [submittingVendorRating, setSubmittingVendorRating] = useState(false);
  const [ratingSuccessMsg, setRatingSuccessMsg] = useState<string | null>(null);

  const refreshData = () => {
    if (!activeProjectId) return;
    setLoading((prev) => (data ? prev : true));
    purchaseApi
      .getSummary(`${activeProjectId}&t=${Date.now()}`)
      .then((res: any) => {
        const payload = res.data ? res.data : res;
        setData(payload);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setData(null);
    refreshData();
  }, [activeProjectId]);

  if (projectLoading || (loading && !data)) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="w-8 h-8 rounded-full border-4 border-[#2648E7] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!activeProjectId || !activeProject) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
        <ShoppingCart size={44} className="text-muted-foreground opacity-40 mb-4" />
        <h2 className="text-xl font-bold text-foreground">No Project Selected</h2>
        <p className="text-sm text-muted-foreground mt-2 max-w-xs">
          Please select a project from the top bar to manage procurement.
        </p>
      </div>
    );
  }

  const handlePrimaryCta = () => {
    if (tab === 'vendors') {
      setVendorCreateTrigger((n) => n + 1);
      return;
    }
    if (tab === 'quotations' && canSeeFinance) {
      setQuoteCreateTrigger((n) => n + 1);
      return;
    }
    setEditingEntry(null);
    setPrefillVendorId(null);
    setShowMaterialModal(true);
  };

  const primaryLabel =
    tab === 'vendors' ? 'Add Vendor' : tab === 'quotations' ? 'New Quotation' : 'Add Material';

  return (
    <div className="flex flex-col h-full bg-background relative">
      {/* Sticky Header + 3-Tab Strip */}
      <div className="bg-white border-b border-border px-4 pt-3.5 pb-0 shrink-0 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center justify-between mb-2.5 gap-3">
            <h2 className="text-base font-bold text-foreground" style={{ fontFamily: 'var(--font-display)' }}>
              Procurement
            </h2>
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="flex items-center gap-1.5 text-xs font-bold text-white px-3.5 py-2 rounded-xl transition-opacity hover:opacity-95 shadow-2xs cursor-pointer"
              style={{ backgroundColor: '#2648E7' }}
            >
              <Plus size={14} />
              <span>{primaryLabel}</span>
            </button>
          </div>

          <div className="flex gap-1 overflow-x-auto hide-scrollbar">
            {visibleTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSearchParams({ tab: t.id }, { replace: true })}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold border-b-2 shrink-0 transition-colors whitespace-nowrap cursor-pointer ${
                  tab === t.id
                    ? 'border-[#2648E7] text-[#2648E7]'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 py-5">
          {tab === 'materials' && (
            <MaterialsTab
              projectId={activeProjectId}
              received={data?.received || []}
              inventory={data?.inventory || []}
              consumptionLogs={data?.consumption_logs || []}
              vendors={data?.vendors || []}
              budget={data?.materials_budget}
              stats={data?.materials_stats}
              onRefresh={refreshData}
              onOpenAddEntry={() => {
                setEditingEntry(null);
                setPrefillVendorId(null);
                setShowMaterialModal(true);
              }}
              onEditEntry={(entry) => {
                setEditingEntry(entry);
                setPrefillVendorId(entry.vendorId || null);
                setShowMaterialModal(true);
              }}
              onRateVendor={(vendorId, vendorName) => {
                setRateVendorTarget({ id: vendorId, name: vendorName });
                setVendorRatingScore(5);
                setVendorRatingHover(0);
                setVendorRatingComment('');
                setSelectedRatingTags([]);
                setRatingSuccessMsg(null);
              }}
            />
          )}

          {tab === 'vendors' && (
            <VendorsPage
              externalCreateTrigger={vendorCreateTrigger}
              onRecordMaterialForVendor={(vendorId) => {
                setEditingEntry(null);
                setPrefillVendorId(vendorId);
                setSearchParams({ tab: 'materials' }, { replace: true });
                setShowMaterialModal(true);
              }}
            />
          )}

          {tab === 'quotations' && canSeeFinance && (
            <QuotationsSection externalCreateTrigger={quoteCreateTrigger} />
          )}
        </div>
      </div>

      {/* Entry-Based Material Modal */}
      <MaterialEntryModal
        isOpen={showMaterialModal}
        onClose={() => {
          setShowMaterialModal(false);
          setEditingEntry(null);
          setPrefillVendorId(null);
        }}
        onSuccess={refreshData}
        projectId={activeProjectId}
        data={data}
        initialVendorId={prefillVendorId}
        editingEntry={editingEntry}
      />

      {/* Quick Rate Vendor Modal */}
      {rateVendorTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="bg-white w-full max-w-md rounded-2xl border border-border shadow-2xl overflow-hidden flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-border bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="size-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                  <Star size={16} className="fill-amber-500" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground">Rate {rateVendorTarget.name}</h3>
                  <p className="text-[11px] text-muted-foreground">Supplier Delivery & Quality Review</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRateVendorTarget(null)}
                className="size-7 rounded-full bg-muted flex items-center justify-center text-muted-foreground hover:bg-muted/80 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {ratingSuccessMsg ? (
                <div className="p-4 text-center space-y-2">
                  <div className="size-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 size={20} />
                  </div>
                  <p className="font-bold text-sm text-emerald-800">{ratingSuccessMsg}</p>
                </div>
              ) : (
                <>
                  <div className="text-center p-3 bg-slate-50 rounded-xl border border-border">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">
                      Overall Score
                    </p>
                    <div className="flex items-center justify-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onMouseEnter={() => setVendorRatingHover(star)}
                          onMouseLeave={() => setVendorRatingHover(0)}
                          onClick={() => setVendorRatingScore(star)}
                          className="p-1 hover:scale-110 transition-transform cursor-pointer"
                        >
                          <Star
                            size={26}
                            className={
                              star <= (vendorRatingHover || vendorRatingScore)
                                ? 'text-amber-500 fill-amber-500'
                                : 'text-muted-foreground/30'
                            }
                          />
                        </button>
                      ))}
                    </div>
                    <p className="text-xs font-bold text-foreground mt-1">
                      {vendorRatingScore}/5 —{' '}
                      {vendorRatingScore === 5
                        ? 'On-Time & Prompt'
                        : vendorRatingScore === 4
                        ? 'Good Service'
                        : vendorRatingScore === 3
                        ? 'Average'
                        : vendorRatingScore === 2
                        ? 'Slow / Delayed'
                        : 'Critical Delay or Damage'}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-muted-foreground">Quick Tags</label>
                    <div className="flex flex-wrap gap-1.5">
                      {['On-Time', 'Good Quality', 'Fair Pricing', 'Slow Delivery', 'Damaged Goods'].map((tag) => {
                        const isSelected = selectedRatingTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() =>
                              setSelectedRatingTags((prev) =>
                                isSelected ? prev.filter((t) => t !== tag) : [...prev, tag]
                              )
                            }
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#2648E7] text-white border-[#2648E7]'
                                : 'bg-white text-muted-foreground border-border hover:bg-muted'
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-foreground">Notes</label>
                    <textarea
                      rows={2}
                      value={vendorRatingComment}
                      onChange={(e) => setVendorRatingComment(e.target.value)}
                      placeholder="Optional delivery or quality feedback..."
                      className="w-full bg-white border border-border rounded-xl p-2.5 text-xs focus:outline-none focus:border-[#2648E7]"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="p-3 border-t border-border flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setRateVendorTarget(null)}
                className="px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted rounded-lg cursor-pointer"
              >
                Close
              </button>
              {!ratingSuccessMsg && (
                <button
                  type="button"
                  disabled={submittingVendorRating}
                  onClick={async () => {
                    if (!rateVendorTarget) return;
                    setSubmittingVendorRating(true);
                    try {
                      const tags = selectedRatingTags.length > 0 ? `[${selectedRatingTags.join(', ')}] ` : '';
                      const comment = `${tags}${vendorRatingComment.trim()}`.trim() || undefined;
                      await vendorsApi.rateVendor(rateVendorTarget.id, vendorRatingScore, comment);
                      setRatingSuccessMsg(`Saved ${vendorRatingScore}/5 rating for ${rateVendorTarget.name}.`);
                      setTimeout(() => {
                        setRateVendorTarget(null);
                        setRatingSuccessMsg(null);
                      }, 1000);
                    } catch (err: any) {
                      alert(err?.message || 'Failed to submit rating');
                    } finally {
                      setSubmittingVendorRating(false);
                    }
                  }}
                  className="px-4 py-1.5 text-xs font-bold bg-[#2648E7] text-white rounded-lg hover:opacity-95 shadow-2xs disabled:opacity-50 cursor-pointer"
                >
                  {submittingVendorRating ? 'Saving...' : 'Submit Rating'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
