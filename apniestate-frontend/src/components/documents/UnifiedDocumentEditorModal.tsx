import React, { useEffect, useState, useRef } from 'react';
import {
  X,
  Undo2,
  Redo2,
  RotateCcw,
  Plus,
  Download,
  Printer,
  Save,
  Image as ImageIcon,
  Trash2,
  ArrowUp,
  ArrowDown,
  Lock,
  AlignLeft,
  AlignCenter,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import {
  documentsUnifiedApi,
  type UnifiedDocType,
  type UnifiedDocumentPayload,
  type UnifiedDocumentTemplateConfig,
  type UnifiedSectionId,
} from '@/api/documents';
import { generateUnifiedDocumentPdf } from '@/utils/unifiedDocumentPdf';
import { uploadAssetFile } from '@/utils/fileUpload';
import { useAuth } from '@/context/AuthContext';

interface UnifiedDocumentEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  docType: Exclude<UnifiedDocType, 'ORG_DEFAULT'>;
  entityId: string;
  title?: string;
  payload: UnifiedDocumentPayload;
  isFinalized?: boolean;
  initialTemplateConfig?: Partial<UnifiedDocumentTemplateConfig> | null;
  onSaved?: (config: UnifiedDocumentTemplateConfig) => void;
}

function InlineEditableText({
  value,
  placeholder,
  multiline = false,
  className = '',
  onChange,
}: {
  value: string;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
  onChange: (next: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  if (editing) {
    const commit = () => {
      setEditing(false);
      if (draft !== value) onChange(draft);
    };

    if (multiline) {
      return (
        <textarea
          autoFocus
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          className={`w-full bg-blue-50/70 border border-[#2648E7] rounded px-2 py-1 text-slate-900 outline-none ${className}`}
        />
      );
    }

    return (
      <input
        autoFocus
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            setDraft(value);
            setEditing(false);
          }
        }}
        className={`w-full bg-blue-50/70 border border-[#2648E7] rounded px-1.5 py-0.5 text-slate-900 outline-none ${className}`}
      />
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      onClick={() => setEditing(true)}
      onKeyDown={(e) => e.key === 'Enter' && setEditing(true)}
      title="Click to edit text"
      className={`cursor-text rounded px-0.5 transition-colors hover:bg-blue-50 hover:ring-1 hover:ring-blue-200 inline-block whitespace-pre-wrap ${
        !value ? 'text-slate-400 italic' : ''
      } ${className}`}
    >
      {value || placeholder || 'Click to edit'}
    </span>
  );
}

const SECTION_LABELS: Record<UnifiedSectionId, string> = {
  header: 'Company Header & Title',
  meta: 'Party & Document Info',
  table: 'Line Items Table',
  totals: 'Financial Summary',
  custom_blocks: 'Custom Content Blocks',
  notes_terms: 'Notes & Terms',
  signatory_footer: 'Signatory & Footer',
};

export default function UnifiedDocumentEditorModal({
  isOpen,
  onClose,
  docType,
  entityId,
  title,
  payload,
  isFinalized = false,
  initialTemplateConfig,
  onSaved,
}: UnifiedDocumentEditorModalProps) {
  const { user } = useAuth();
  const canSaveTemplate =
    user?.role === 'BUILDER' ||
    user?.role === 'ADMIN' ||
    (user?.role === 'HR' && docType === 'SALARY_SLIP') ||
    (user?.role === 'ACCOUNTANT' && ['INVOICE', 'PAYMENT_RECEIPT', 'EXPENSE_RECEIPT', 'QUOTATION'].includes(docType));

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [saveOrgBranding, setSaveOrgBranding] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const [config, setConfig] = useState<UnifiedDocumentTemplateConfig | null>(null);
  const [defaultBaseline, setDefaultBaseline] = useState<UnifiedDocumentTemplateConfig | null>(null);
  const [activePayload, setActivePayload] = useState<UnifiedDocumentPayload>(payload);
  const [history, setHistory] = useState<UnifiedDocumentTemplateConfig[]>([]);
  const [future, setFuture] = useState<UnifiedDocumentTemplateConfig[]>([]);

  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      setStatusMsg('');
      try {
        const res = await documentsUnifiedApi.getSnapshot(docType, entityId);
        if (!active) return;
        const baseTemplate = res.data?.defaultTemplate;
        const snap = res.data?.snapshot;

        if (baseTemplate) setDefaultBaseline(baseTemplate);
        const resolved = snap?.template_config
          ? snap.template_config
          : initialTemplateConfig && baseTemplate
          ? { ...baseTemplate, ...initialTemplateConfig }
          : baseTemplate;

        if (resolved) {
          setConfig(resolved);
          setHistory([]);
          setFuture([]);
        }
        setActivePayload(snap?.is_finalized && snap?.payload ? snap.payload : payload);
      } catch (err) {
        console.error('Failed to load document state:', err);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [isOpen, docType, entityId]);

  if (!isOpen) return null;

  const commitConfig = (next: UnifiedDocumentTemplateConfig) => {
    if (config) {
      setHistory((prev) => [...prev.slice(-24), config]);
      setFuture([]);
    }
    setConfig(next);
  };

  const handleUndo = () => {
    if (history.length === 0 || !config) return;
    const previous = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [config, ...f]);
    setConfig(previous);
  };

  const handleRedo = () => {
    if (future.length === 0 || !config) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, config]);
    setConfig(next);
  };

  const handleResetToDefault = async () => {
    if (!confirm('Reset layout and text customizations back to the clean default template?')) return;
    try {
      const res = await documentsUnifiedApi.getTemplate(docType);
      if (res.data?.resolved) {
        commitConfig(res.data.resolved);
        setStatusMsg('Reset to default template');
      } else if (defaultBaseline) {
        commitConfig(defaultBaseline);
      }
    } catch {
      if (defaultBaseline) commitConfig(defaultBaseline);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !config) return;
    try {
      const url = await uploadAssetFile(file, { scope: 'branding', allowDataUrlFallback: true });
      commitConfig({ ...config, logoUrl: url });
    } catch {
      alert('Failed to read logo file.');
    } finally {
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleAddRow = () => {
    if (!config) return;
    const colLen = Math.max(1, config.columns.length);
    const cells = Array.from({ length: colLen }, (_, idx) => (idx === 0 ? 'Additional note / item' : '—'));
    commitConfig({
      ...config,
      extraRows: [...(config.extraRows || []), { id: `row_${Date.now()}`, cells, isCustom: true }],
    });
  };

  const handleAddTextBlock = () => {
    if (!config) return;
    commitConfig({
      ...config,
      customBlocks: [
        ...(config.customBlocks || []),
        {
          id: `blk_${Date.now()}`,
          title: 'Additional Information',
          content: 'Enter custom instructions, bank details, or remarks here.',
          align: 'left',
        },
      ],
    });
  };

  const moveSection = (sec: UnifiedSectionId, dir: -1 | 1) => {
    if (!config) return;
    const idx = config.sectionOrder.indexOf(sec);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= config.sectionOrder.length) return;
    const next = [...config.sectionOrder];
    const [removed] = next.splice(idx, 1);
    next.splice(target, 0, removed);
    commitConfig({ ...config, sectionOrder: next });
  };

  const adjustColumnWidth = (colIdx: number, delta: number) => {
    if (!config) return;
    const updated = config.columns.map((c, idx) =>
      idx === colIdx ? { ...c, widthPct: Math.max(10, Math.min(70, (c.widthPct || 25) + delta)) } : c
    );
    commitConfig({ ...config, columns: updated });
  };

  const handleSave = async () => {
    if (!config) return;
    try {
      setSaving(true);
      setStatusMsg('');
      await documentsUnifiedApi.saveSnapshot({
        doc_type: docType,
        entity_id: entityId,
        doc_number: activePayload.docNumber,
        title: title || config.docHeading,
        payload: activePayload,
        template_config: config,
        is_finalized: isFinalized,
        save_as_template: canSaveTemplate && saveAsTemplate,
        save_org_branding: canSaveTemplate && saveOrgBranding,
      });
      setStatusMsg(saveAsTemplate ? 'Document & default template saved' : 'Document saved for this record');
      onSaved?.(config);
    } catch (err: any) {
      alert(err?.message || 'Failed to save document');
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async (openPrint = false) => {
    if (!config) return;
    try {
      setExporting(true);
      await generateUnifiedDocumentPdf(docType, activePayload, config, {
        download: !openPrint,
        openPrint,
        filename: `${docType}_${activePayload.docNumber}`,
      });
    } finally {
      setExporting(false);
    }
  };

  const renderSection = (sec: UnifiedSectionId, idx: number, total: number) => {
    if (!config) return null;

    const sectionWrapper = (children: React.ReactNode) => (
      <div key={sec} className="group relative rounded-lg transition-all hover:ring-1 hover:ring-blue-200/80 p-1 -m-1">
        <div className="hidden group-hover:flex items-center gap-1 absolute -top-2.5 right-2 bg-white border border-slate-200 shadow-xs rounded-md px-1.5 py-0.5 z-10 print:hidden">
          <span className="text-[9px] font-bold text-slate-400 uppercase mr-1">{SECTION_LABELS[sec]}</span>
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => moveSection(sec, -1)}
            className="p-0.5 text-slate-500 hover:text-[#2648E7] disabled:opacity-30"
            title="Move section up"
          >
            <ArrowUp size={11} />
          </button>
          <button
            type="button"
            disabled={idx === total - 1}
            onClick={() => moveSection(sec, 1)}
            className="p-0.5 text-slate-500 hover:text-[#2648E7] disabled:opacity-30"
            title="Move section down"
          >
            <ArrowDown size={11} />
          </button>
        </div>
        {children}
      </div>
    );

    if (sec === 'header') {
      return sectionWrapper(
        <div className="border-b-2 pb-4 mb-4" style={{ borderColor: config.accentColor }}>
          <div className={`flex flex-col sm:flex-row gap-4 ${config.headerAlign === 'center' ? 'items-center text-center sm:flex-col' : 'justify-between items-start'}`}>
            <div className={`flex gap-3 items-center ${config.headerAlign === 'center' ? 'flex-col' : ''}`}>
              {config.logoUrl && (
                <div className="relative group/logo shrink-0">
                  <img src={config.logoUrl} alt="Company Logo" className="h-14 w-auto max-w-[140px] object-contain" />
                  <button
                    type="button"
                    onClick={() => commitConfig({ ...config, logoUrl: '' })}
                    className="hidden group-hover/logo:flex absolute -top-1.5 -right-1.5 size-5 rounded-full bg-red-500 text-white items-center justify-center shadow"
                    title="Remove logo"
                  >
                    <X size={11} />
                  </button>
                </div>
              )}
              <div className="space-y-0.5">
                <div>
                  <InlineEditableText
                    value={config.companyName}
                    placeholder="Company Name"
                    className="text-lg font-extrabold text-slate-900"
                    onChange={(v) => commitConfig({ ...config, companyName: v })}
                  />
                </div>
                <div>
                  <InlineEditableText
                    value={config.tagline}
                    placeholder="Add tagline"
                    className="text-[11px] text-slate-500"
                    onChange={(v) => commitConfig({ ...config, tagline: v })}
                  />
                </div>
                <div>
                  <InlineEditableText
                    value={config.companyAddress}
                    placeholder="Add company address"
                    className="text-[11px] text-slate-600"
                    onChange={(v) => commitConfig({ ...config, companyAddress: v })}
                  />
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                  <InlineEditableText
                    value={config.contactPhone}
                    placeholder="Phone"
                    onChange={(v) => commitConfig({ ...config, contactPhone: v })}
                  />
                  <span>·</span>
                  <InlineEditableText
                    value={config.contactEmail}
                    placeholder="Email"
                    onChange={(v) => commitConfig({ ...config, contactEmail: v })}
                  />
                  <span>·</span>
                  <InlineEditableText
                    value={config.gstin}
                    placeholder="GSTIN (Optional)"
                    onChange={(v) => commitConfig({ ...config, gstin: v })}
                  />
                </div>
              </div>
            </div>

            <div className={config.headerAlign === 'center' ? 'text-center' : 'text-right shrink-0'}>
              <div>
                <InlineEditableText
                  value={config.docHeading}
                  placeholder="DOCUMENT TITLE"
                  className="text-base font-black tracking-wide uppercase"
                  onChange={(v) => commitConfig({ ...config, docHeading: v })}
                />
              </div>
              <div>
                <InlineEditableText
                  value={config.docSubheading}
                  placeholder="Add subtitle"
                  className="text-[11px] text-slate-500"
                  onChange={(v) => commitConfig({ ...config, docSubheading: v })}
                />
              </div>
              <p className="text-xs font-mono font-semibold text-slate-700 mt-1">Ref #: {activePayload.docNumber}</p>
              <p className="text-[11px] text-slate-500">Date: {activePayload.issueDate}</p>
            </div>
          </div>
        </div>
      );
    }

    if (sec === 'meta') {
      return sectionWrapper(
        <div className="mb-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            {activePayload.partyTitle && (
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                {activePayload.partyTitle}
                <span title="Verified record">
                  <Lock size={10} className="text-slate-400" />
                </span>
              </p>
            )}
            <p className="font-bold text-slate-900 mt-0.5">{activePayload.partyName || '—'}</p>
            {(activePayload.partyDetails || []).map((line, i) => (
              <p key={i} className="text-[11px] text-slate-600">{line}</p>
            ))}
          </div>
          <div className="space-y-1 sm:text-right">
            {(activePayload.metaFields || []).map((f, i) => (
              <div key={i} className="flex sm:justify-end gap-2 text-[11px]">
                <span className="font-semibold text-slate-500">{f.label}:</span>
                <span className="font-bold text-slate-800">{f.value}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (sec === 'table') {
      const sumWidth = config.columns.reduce((s, c) => s + (c.widthPct || 25), 0) || 100;
      return sectionWrapper(
        <div className="mb-4 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr style={{ backgroundColor: config.accentColor }} className="text-white">
                {config.columns.map((col, colIdx) => (
                  <th
                    key={col.key + colIdx}
                    style={{ width: `${Math.round(((col.widthPct || 25) / sumWidth) * 100)}%` }}
                    className={`p-2 border border-slate-300 font-bold text-${col.align || 'left'}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <InlineEditableText
                        value={col.label}
                        className="text-white hover:text-slate-900"
                        onChange={(v) => {
                          const updated = config.columns.map((c, idx) => (idx === colIdx ? { ...c, label: v } : c));
                          commitConfig({ ...config, columns: updated });
                        }}
                      />
                      <span className="inline-flex items-center gap-0.5 text-[9px] opacity-75 print:hidden">
                        <button
                          type="button"
                          onClick={() => adjustColumnWidth(colIdx, -5)}
                          className="px-1 rounded bg-white/15 hover:bg-white/30"
                          title="Narrow column"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustColumnWidth(colIdx, 5)}
                          className="px-1 rounded bg-white/15 hover:bg-white/30"
                          title="Widen column"
                        >
                          +
                        </button>
                      </span>
                    </div>
                  </th>
                ))}
                {(config.extraRows || []).length > 0 && <th className="w-8 p-1 bg-slate-800 border border-slate-300 print:hidden" />}
              </tr>
            </thead>
            <tbody>
              {(activePayload.verifiedRows || []).map((row, rIdx) => (
                <tr key={`v_${rIdx}`} className="border-b border-slate-200 bg-white">
                  {config.columns.map((col, cIdx) => (
                    <td key={cIdx} className={`p-2 border border-slate-200 text-slate-800 text-${col.align || 'left'}`}>
                      <span className="inline-flex items-center gap-1">
                        {row[cIdx] ?? ''}
                        {cIdx === config.columns.length - 1 && (
                          <span title="Verified accounting amount" className="inline-flex">
                            <Lock size={9} className="text-slate-300 shrink-0" />
                          </span>
                        )}
                      </span>
                    </td>
                  ))}
                  {(config.extraRows || []).length > 0 && <td className="border border-slate-200 print:hidden" />}
                </tr>
              ))}
              {(config.extraRows || []).map((row, rIdx) => (
                <tr key={row.id} className="border-b border-slate-200 bg-blue-50/20">
                  {config.columns.map((col, cIdx) => (
                    <td key={cIdx} className={`p-1.5 border border-slate-200 text-${col.align || 'left'}`}>
                      <InlineEditableText
                        value={row.cells[cIdx] || ''}
                        placeholder="Edit cell..."
                        className="w-full"
                        onChange={(v) => {
                          const nextRows = config.extraRows.map((er, idx) => {
                            if (idx !== rIdx) return er;
                            const cells = [...er.cells];
                            cells[cIdx] = v;
                            return { ...er, cells };
                          });
                          commitConfig({ ...config, extraRows: nextRows });
                        }}
                      />
                    </td>
                  ))}
                  <td className="p-1 border border-slate-200 text-center print:hidden">
                    <button
                      type="button"
                      onClick={() =>
                        commitConfig({ ...config, extraRows: config.extraRows.filter((_, idx) => idx !== rIdx) })
                      }
                      className="text-red-500 hover:bg-red-50 p-1 rounded"
                      title="Remove custom row"
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (sec === 'totals') {
      if (!activePayload.totals || activePayload.totals.length === 0) return null;
      return sectionWrapper(
        <div className="mb-4 flex justify-end">
          <div className="w-full sm:w-72 border border-slate-200 rounded-lg overflow-hidden text-xs">
            {activePayload.totals.map((line, i) => (
              <div
                key={i}
                style={line.emphasis ? { backgroundColor: config.accentColor } : undefined}
                className={`flex items-center justify-between px-3 py-2 ${
                  line.emphasis ? 'text-white font-black' : 'bg-white border-b border-slate-100 text-slate-700'
                }`}
              >
                <span className="flex items-center gap-1">
                  {line.label}
                  {line.emphasis && <Lock size={10} className="opacity-70" />}
                </span>
                <span className="font-bold">{line.value}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (sec === 'custom_blocks') {
      if (!config.customBlocks || config.customBlocks.length === 0) return null;
      return sectionWrapper(
        <div className="mb-4 space-y-2">
          {config.customBlocks.map((blk, bIdx) => (
            <div key={blk.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 relative group/blk">
              <button
                type="button"
                onClick={() =>
                  commitConfig({ ...config, customBlocks: config.customBlocks.filter((_, i) => i !== bIdx) })
                }
                className="hidden group-hover/blk:flex absolute top-2 right-2 p-1 text-red-500 hover:bg-red-50 rounded print:hidden"
                title="Remove text block"
              >
                <Trash2 size={12} />
              </button>
              <div className={`text-${blk.align || 'left'}`}>
                <div>
                  <InlineEditableText
                    value={blk.title || ''}
                    placeholder="Block Heading"
                    className="text-xs font-bold text-slate-800"
                    onChange={(v) => {
                      const next = config.customBlocks.map((b, i) => (i === bIdx ? { ...b, title: v } : b));
                      commitConfig({ ...config, customBlocks: next });
                    }}
                  />
                </div>
                <div className="mt-1">
                  <InlineEditableText
                    value={blk.content}
                    placeholder="Enter content..."
                    multiline
                    className="text-xs text-slate-600 w-full"
                    onChange={(v) => {
                      const next = config.customBlocks.map((b, i) => (i === bIdx ? { ...b, content: v } : b));
                      commitConfig({ ...config, customBlocks: next });
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (sec === 'notes_terms') {
      return sectionWrapper(
        <div className="mb-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-t border-slate-200 pt-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Notes</p>
            <InlineEditableText
              value={config.notesText}
              placeholder="Click to add notes..."
              multiline
              className="text-[11px] text-slate-600 w-full"
              onChange={(v) => commitConfig({ ...config, notesText: v })}
            />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Terms &amp; Declaration</p>
            <InlineEditableText
              value={config.termsText}
              placeholder="Click to edit terms..."
              multiline
              className="text-[11px] text-slate-600 w-full"
              onChange={(v) => commitConfig({ ...config, termsText: v })}
            />
          </div>
        </div>
      );
    }

    if (sec === 'signatory_footer') {
      return sectionWrapper(
        <div className="pt-4 mt-4 border-t border-slate-200 space-y-4">
          <div className="flex justify-end">
            <div className="w-52 text-center space-y-1">
              {config.signatoryImage && (
                <img src={config.signatoryImage} alt="Signature" className="h-10 mx-auto object-contain" />
              )}
              <div className="border-t border-slate-300 pt-1">
                <div>
                  <InlineEditableText
                    value={config.signatoryName}
                    placeholder="Signatory Name"
                    className="text-xs font-bold text-slate-800"
                    onChange={(v) => commitConfig({ ...config, signatoryName: v })}
                  />
                </div>
                <div>
                  <InlineEditableText
                    value={config.signatoryLabel}
                    placeholder="Authorized Signatory"
                    className="text-[10px] text-slate-500"
                    onChange={(v) => commitConfig({ ...config, signatoryLabel: v })}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-2 flex items-center justify-between text-[10px] text-slate-400">
            <InlineEditableText
              value={config.footerText}
              placeholder="Custom footer text..."
              onChange={(v) => commitConfig({ ...config, footerText: v })}
            />
            <span>Page 1 of 1</span>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-slate-100 rounded-2xl w-full max-w-5xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden border border-slate-300">
        {/* Compact Action Toolbar */}
        <div className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <FileText size={16} className="text-[#2648E7]" />
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                {title || config?.docHeading || 'Document Editor'}
              </h3>
              <p className="text-[10px] text-slate-500">Click any text or header to edit · Financial figures are ledger-verified</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleLogoUpload}
            />

            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0 || !config}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              title="Undo"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0 || !config}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              title="Redo"
            >
              <Redo2 size={14} />
            </button>

            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              disabled={!config}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              <ImageIcon size={13} /> Logo
            </button>
            <button
              type="button"
              onClick={handleAddRow}
              disabled={!config}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              <Plus size={13} /> Row
            </button>
            <button
              type="button"
              onClick={handleAddTextBlock}
              disabled={!config}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              <Plus size={13} /> Text Block
            </button>

            {config && (
              <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => commitConfig({ ...config, headerAlign: 'left' })}
                  className={`p-1.5 ${config.headerAlign === 'left' ? 'bg-slate-100 text-[#2648E7]' : 'text-slate-500'}`}
                  title="Left align header"
                >
                  <AlignLeft size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => commitConfig({ ...config, headerAlign: 'center' })}
                  className={`p-1.5 ${config.headerAlign === 'center' ? 'bg-slate-100 text-[#2648E7]' : 'text-slate-500'}`}
                  title="Center align header"
                >
                  <AlignCenter size={13} />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleResetToDefault}
              disabled={!config}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
              title="Reset to default template"
            >
              <RotateCcw size={13} /> Reset
            </button>

            <button
              type="button"
              onClick={() => handleExportPdf(true)}
              disabled={!config || exporting}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              <Printer size={13} /> Print
            </button>
            <button
              type="button"
              onClick={() => handleExportPdf(false)}
              disabled={!config || exporting}
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
            >
              <Download size={13} /> PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Close document editor"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Scrollable A4 Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6">
          {loading || !config ? (
            <div className="bg-white max-w-[794px] mx-auto rounded-lg p-16 text-center shadow-sm border border-slate-200">
              <div className="inline-block size-6 border-2 border-[#2648E7] border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-slate-500 mt-2">Loading A4 business document preview...</p>
            </div>
          ) : (
            <div
              className={`bg-white max-w-[794px] mx-auto rounded-sm shadow-md border border-slate-200 p-6 sm:p-10 ${
                config.fontSize === 'sm' ? 'text-xs' : config.fontSize === 'lg' ? 'text-base' : 'text-sm'
              }`}
            >
              {config.sectionOrder.map((sec, idx) => renderSection(sec, idx, config.sectionOrder.length))}
            </div>
          )}
        </div>

        {/* Clean Save Bar */}
        <div className="bg-white border-t border-slate-200 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            {canSaveTemplate && (
              <>
                <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={saveAsTemplate}
                    onChange={(e) => setSaveAsTemplate(e.target.checked)}
                    className="rounded border-slate-300 text-[#2648E7] accent-[#2648E7]"
                  />
                  <span>Save as default template for future {docType.replace(/_/g, ' ').toLowerCase()}s</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={saveOrgBranding}
                    onChange={(e) => setSaveOrgBranding(e.target.checked)}
                    className="rounded border-slate-300 text-[#2648E7] accent-[#2648E7]"
                  />
                  <span>Update organization logo &amp; contact across all docs</span>
                </label>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            {statusMsg && (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 size={14} /> {statusMsg}
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={!config || saving}
              className="px-4 py-2 rounded-xl bg-[#2648E7] text-white text-xs font-bold hover:bg-[#1e3bbd] shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save size={14} />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
