import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileText,
  Plus,
  Download,
  Trash2,
  Edit3,
  X,
  Eye,
  Printer,
  Camera,
  Building2,
  PenTool,
  Search,
  Check,
  Upload,
  RotateCcw,
  BookOpen,
} from 'lucide-react';
import { apiClient } from '@/api/client';
import { companiesApi, type QuotationBranding } from '@/api/companies';
import { useProject } from '@/context/ProjectContext';
import {
  CURRENT_SOR_CATALOG,
  SOR_CATEGORIES,
  SOR_VERSION_LABEL,
  type SorScheduleItem,
} from '@/data/sorCatalog';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import ChallanCameraUpload from '@/components/shared/ChallanCameraUpload';
import UnifiedDocumentEditorModal from '@/components/documents/UnifiedDocumentEditorModal';
import { mapQuotationToDocumentPayload } from '@/utils/documentMappers';

export interface QuotationItem {
  id?: string;
  sor_code?: string | null;
  sor_rate?: number | null;
  category?: string | null;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
}

export interface ClientQuotation {
  id: string;
  quotation_number: string;
  project_id?: string;
  company_id?: string;
  created_by_name?: string;
  subject?: string | null;
  sor_adjustment_pct?: number;
  branding_snapshot?: Partial<QuotationBranding> | null;
  client_name: string;
  client_email?: string;
  client_phone?: string;
  client_address?: string;
  date: string;
  valid_until?: string;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED';
  items: QuotationItem[];
  subtotal: number;
  discount_type: 'PERCENT' | 'FIXED';
  discount_value: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  grand_total: number;
  terms?: string;
  notes?: string;
  attachment_url?: string;
  created_at: string;
}

interface QuotationsSectionProps {
  externalCreateTrigger?: number;
}

const DEFAULT_BRANDING: QuotationBranding = {
  companyName: 'Your Company Name',
  tagline: 'Engineers, Builders & Civil Contractors',
  gstin: '',
  pan: '',
  phone: '',
  email: '',
  website: '',
  address: '',
  logoUrl: '',
  accentColor: '#0F172A',
  signatureUrl: '',
  signatoryName: 'Authorized Signatory',
  signatoryTitle: 'Director / Proprietor',
  defaultTerms:
    '1. Rates align with prevailing CPWD/State SOR benchmarks unless specified otherwise.\n2. Payment Terms: 40% advance with work order, 50% running bill, 10% on final handover.\n3. Applicable GST extra at prevailing statutory rate.\n4. Quotation valid for 15 days from issue date.',
};

const BRAND_ACCENTS = [
  { label: 'Obsidian Slate', hex: '#0F172A' },
  { label: 'Royal Navy', hex: '#1E3A8A' },
  { label: 'Executive Cobalt', hex: '#2648E7' },
  { label: 'Charcoal Steel', hex: '#334155' },
  { label: 'Emerald Slate', hex: '#065F46' },
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#0F172A').replace('#', '');
  if (clean.length !== 6) return [15, 23, 42];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [isNaN(r) ? 15 : r, isNaN(g) ? 23 : g, isNaN(b) ? 42 : b];
}

function amountToIndianWords(num: number): string {
  const whole = Math.round(num);
  if (whole <= 0) return 'Zero Rupees Only';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigit = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
  };

  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const hundred = Math.floor((whole % 1000) / 100);
  const rest = whole % 100;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${twoDigit(crore) || crore} Crore`);
  if (lakh > 0) parts.push(`${twoDigit(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigit(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ones[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigit(rest));
  return `INR ${parts.join(' ').trim()} Only`;
}

async function uploadFileOrDataUrl(fileOrBlob: File | Blob, fileName: string): Promise<string> {
  const formData = new FormData();
  formData.append('file', fileOrBlob, fileName);
  const token = localStorage.getItem('access_token') || localStorage.getItem('token');
  const API_BASE = import.meta.env.VITE_API_URL || '/api';
  const res = await fetch(`${API_BASE}/cloudinary/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (!res.ok) throw new Error('Upload failed');
  const json = await res.json();
  return json.result?.secure_url || '';
}

async function loadImageAsPngDataUrl(src: string): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!src) return null;
  if (src.startsWith('data:image/')) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ dataUrl: src, width: img.width || 200, height: img.height || 80 });
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 200;
        canvas.height = img.naturalHeight || img.height || 80;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export default function QuotationsSection({ externalCreateTrigger }: QuotationsSectionProps = {}) {
  const { activeProjectId, activeProject } = useProject();
  const [quotations, setQuotations] = useState<ClientQuotation[]>([]);
  const [branding, setBranding] = useState<QuotationBranding>(DEFAULT_BRANDING);
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [showBrandingModal, setShowBrandingModal] = useState(false);
  const [showSorPicker, setShowSorPicker] = useState(false);
  const [previewQuote, setPreviewQuote] = useState<ClientQuotation | null>(null);
  const [customizeDocQuote, setCustomizeDocQuote] = useState<ClientQuotation | null>(null);
  const [editingQuote, setEditingQuote] = useState<ClientQuotation | null>(null);

  // Branding modal state
  const [brandDraft, setBrandDraft] = useState<QuotationBranding>(DEFAULT_BRANDING);
  const [brandSaving, setBrandSaving] = useState(false);
  const [brandSuccess, setBrandSuccess] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [sigTab, setSigTab] = useState<'draw' | 'upload'>('draw');
  const [hasDrawnSig, setHasDrawnSig] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  // SOR Picker state
  const [sorSearch, setSorSearch] = useState('');
  const [sorCategory, setSorCategory] = useState<string>('All Categories');
  const [selectedSorCodes, setSelectedSorCodes] = useState<Record<string, boolean>>({});

  // Quotation form state
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [subject, setSubject] = useState('');
  const [quoteDate, setQuoteDate] = useState(new Date().toISOString().split('T')[0]);
  const [validUntil, setValidUntil] = useState('');
  const [status, setStatus] = useState<ClientQuotation['status']>('DRAFT');
  const [sorAdjustmentPct, setSorAdjustmentPct] = useState<number>(0);
  const [items, setItems] = useState<QuotationItem[]>([
    {
      sor_code: CURRENT_SOR_CATALOG[7].sorCode,
      sor_rate: CURRENT_SOR_CATALOG[7].rate,
      category: CURRENT_SOR_CATALOG[7].category,
      description: CURRENT_SOR_CATALOG[7].description,
      quantity: 10,
      unit: CURRENT_SOR_CATALOG[7].unit,
      rate: CURRENT_SOR_CATALOG[7].rate,
      amount: 10 * CURRENT_SOR_CATALOG[7].rate,
    },
  ]);
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FIXED'>('FIXED');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [taxRate, setTaxRate] = useState<number>(18);
  const [terms, setTerms] = useState(DEFAULT_BRANDING.defaultTerms);
  const [notes, setNotes] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchAll = async () => {
    setLoading(true);
    try {
      const q = activeProjectId ? `?project_id=${activeProjectId}` : '';
      const [qRes, bRes] = await Promise.all([
        apiClient.get<ClientQuotation[]>(`/finance/quotations${q}`),
        companiesApi.getBranding().catch(() => ({ data: null })),
      ]);
      if (qRes.data) setQuotations(qRes.data);
      if (bRes.data) {
        const merged = { ...DEFAULT_BRANDING, ...bRes.data };
        setBranding(merged);
        setBrandDraft(merged);
      }
    } catch (err) {
      console.error('Failed to load quotations/branding', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [activeProjectId]);

  useEffect(() => {
    if (externalCreateTrigger && externalCreateTrigger > 0) {
      handleOpenCreate();
    }
  }, [externalCreateTrigger]);

  // ─── Signature Canvas Drawing Handlers ──────────────────────────
  const clearSigCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawnSig(false);
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleSigPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    isDrawingRef.current = true;
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !sigCanvasRef.current) return;
    const ctx = sigCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    setHasDrawnSig(true);
  };

  const handleSigPointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleOpenBranding = () => {
    setBrandDraft(branding);
    setHasDrawnSig(false);
    setBrandSuccess(false);
    setSigTab(branding.signatureUrl ? 'upload' : 'draw');
    setShowBrandingModal(true);
  };

  const handleLogoFileChange = async (file: File | null) => {
    if (!file) return;
    setLogoUploading(true);
    try {
      const url = await uploadFileOrDataUrl(file, file.name);
      if (url) setBrandDraft((p) => ({ ...p, logoUrl: url }));
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setBrandDraft((p) => ({ ...p, logoUrl: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setLogoUploading(false);
    }
  };

  const handleSigImageUpload = async (file: File | null) => {
    if (!file) return;
    try {
      const url = await uploadFileOrDataUrl(file, file.name);
      if (url) setBrandDraft((p) => ({ ...p, signatureUrl: url }));
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setBrandDraft((p) => ({ ...p, signatureUrl: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    setBrandSaving(true);
    try {
      let nextBranding = { ...brandDraft };
      if (sigTab === 'draw' && hasDrawnSig && sigCanvasRef.current) {
        const dataUrl = sigCanvasRef.current.toDataURL('image/png');
        try {
          const blob = await (await fetch(dataUrl)).blob();
          const uploadedUrl = await uploadFileOrDataUrl(blob, `esign_${Date.now()}.png`);
          nextBranding.signatureUrl = uploadedUrl || dataUrl;
        } catch {
          nextBranding.signatureUrl = dataUrl;
        }
      }

      const res = await companiesApi.saveBranding(nextBranding);
      const saved = { ...DEFAULT_BRANDING, ...(res.data || nextBranding) };
      setBranding(saved);
      setBrandDraft(saved);
      setBrandSuccess(true);
      setTimeout(() => {
        setShowBrandingModal(false);
        setBrandSuccess(false);
      }, 650);
    } catch (err) {
      console.error('Failed to save branding:', err);
      alert('Failed to save company branding');
    } finally {
      setBrandSaving(false);
    }
  };

  // ─── Quotation Form Helpers ───────────────────────────────────
  const resetForm = () => {
    setEditingQuote(null);
    setClientName('');
    setClientEmail('');
    setClientPhone('');
    setClientAddress('');
    setSubject(activeProject?.name ? `${activeProject.name} — Civil & Finishing Estimate` : '');
    setQuoteDate(new Date().toISOString().split('T')[0]);
    const fifteenDays = new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0];
    setValidUntil(fifteenDays);
    setStatus('DRAFT');
    setSorAdjustmentPct(0);
    setItems([{ sor_code: null, sor_rate: null, description: '', quantity: 1, unit: 'sqm', rate: 0, amount: 0 }]);
    setDiscountType('FIXED');
    setDiscountValue(0);
    setTaxRate(18);
    setTerms(branding.defaultTerms || DEFAULT_BRANDING.defaultTerms);
    setNotes('');
    setAttachmentFile(null);
    setAttachmentUrl('');
    setFormError('');
  };

  const handleOpenCreate = () => {
    resetForm();
    setShowModal(true);
  };

  const handleOpenEdit = (q: ClientQuotation) => {
    setEditingQuote(q);
    setClientName(q.client_name);
    setClientEmail(q.client_email || '');
    setClientPhone(q.client_phone || '');
    setClientAddress(q.client_address || '');
    setSubject(q.subject || '');
    setQuoteDate(q.date ? new Date(q.date).toISOString().split('T')[0] : '');
    setValidUntil(q.valid_until ? new Date(q.valid_until).toISOString().split('T')[0] : '');
    setStatus(q.status);
    setSorAdjustmentPct(q.sor_adjustment_pct || 0);
    setItems(
      q.items.length > 0
        ? q.items
        : [{ sor_code: null, sor_rate: null, description: '', quantity: 1, unit: 'sqm', rate: 0, amount: 0 }]
    );
    setDiscountType(q.discount_type || 'FIXED');
    setDiscountValue(q.discount_value || 0);
    setTaxRate(q.tax_rate ?? 18);
    setTerms(q.terms || branding.defaultTerms || '');
    setNotes(q.notes || '');
    setAttachmentFile(null);
    setAttachmentUrl(q.attachment_url || '');
    setFormError('');
    setShowModal(true);
  };

  const handleItemChange = (index: number, field: keyof QuotationItem, val: any) => {
    const updated = [...items];
    const current = { ...updated[index], [field]: val };
    const q = Number(current.quantity) || 0;
    const r = Number(current.rate) || 0;
    current.amount = q * r;
    updated[index] = current;
    setItems(updated);
  };

  const applySorFactor = (pct: number) => {
    setSorAdjustmentPct(pct);
    setItems((prev) =>
      prev.map((it) => {
        if (!it.sor_rate || it.sor_rate <= 0) return it;
        const adjusted = Math.round(it.sor_rate * (1 + pct / 100) * 100) / 100;
        return { ...it, rate: adjusted, amount: (Number(it.quantity) || 0) * adjusted };
      })
    );
  };

  const handleAddSelectedSorItems = () => {
    const chosen = CURRENT_SOR_CATALOG.filter((s) => selectedSorCodes[s.sorCode]);
    if (chosen.length === 0) return;

    const newRows: QuotationItem[] = chosen.map((s) => {
      const rate = Math.round(s.rate * (1 + sorAdjustmentPct / 100) * 100) / 100;
      return {
        sor_code: s.sorCode,
        sor_rate: s.rate,
        category: s.category,
        description: s.description,
        quantity: 1,
        unit: s.unit,
        rate,
        amount: rate,
      };
    });

    setItems((prev) => {
      const nonEmpty = prev.filter((p) => p.description.trim() !== '');
      return [...nonEmpty, ...newRows];
    });
    setSelectedSorCodes({});
    setShowSorPicker(false);
  };

  const addItemRow = () => {
    setItems([...items, { sor_code: null, sor_rate: null, description: '', quantity: 1, unit: 'sqft', rate: 0, amount: 0 }]);
  };

  const removeItemRow = (index: number) => {
    if (items.length <= 1) return;
    const updated = [...items];
    updated.splice(index, 1);
    setItems(updated);
  };

  const filteredSorCatalog = useMemo(() => {
    const q = sorSearch.trim().toLowerCase();
    return CURRENT_SOR_CATALOG.filter((item) => {
      if (sorCategory !== 'All Categories' && item.category !== sorCategory) return false;
      if (!q) return true;
      return (
        item.sorCode.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [sorSearch, sorCategory]);

  // Financial Calculations
  const subtotal = items.reduce(
    (sum: number, it: QuotationItem) => sum + Number(it.quantity || 0) * Number(it.rate || 0),
    0
  );
  const discountAmount = discountType === 'PERCENT' ? subtotal * (discountValue / 100) : discountValue;
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxAmount = (taxable * taxRate) / 100;
  const grandTotal = taxable + taxAmount;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      setFormError('Client / Organization name is required.');
      return;
    }
    const validItems = items.filter((it: QuotationItem) => it.description.trim());
    if (validItems.length === 0) {
      setFormError('Please add at least one scope item.');
      return;
    }

    setSaving(true);
    setFormError('');

    let finalAttachmentUrl = attachmentUrl;
    if (attachmentFile) {
      try {
        finalAttachmentUrl = (await uploadFileOrDataUrl(attachmentFile, attachmentFile.name)) || finalAttachmentUrl;
      } catch (uploadErr) {
        console.warn('Attachment upload warning:', uploadErr);
      }
    }

    const payload = {
      project_id: activeProjectId,
      subject: subject.trim() || undefined,
      sor_adjustment_pct: sorAdjustmentPct,
      branding_snapshot: branding,
      client_name: clientName.trim(),
      client_email: clientEmail.trim() || undefined,
      client_phone: clientPhone.trim() || undefined,
      client_address: clientAddress.trim() || undefined,
      date: quoteDate,
      valid_until: validUntil || undefined,
      status,
      items: validItems,
      discount_type: discountType,
      discount_value: discountValue,
      tax_rate: taxRate,
      terms,
      notes,
      attachment_url: finalAttachmentUrl || undefined,
    };

    try {
      if (editingQuote) {
        await apiClient.put(`/finance/quotations/${editingQuote.id}`, payload);
      } else {
        await apiClient.post('/finance/quotations', payload);
      }
      setShowModal(false);
      resetForm();
      fetchAll();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save quotation');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this quotation permanently?')) return;
    try {
      await apiClient.delete(`/finance/quotations/${id}`);
      fetchAll();
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateStatus = async (q: ClientQuotation, newStatus: ClientQuotation['status']) => {
    try {
      await apiClient.put(`/finance/quotations/${q.id}`, { status: newStatus });
      fetchAll();
    } catch (err) {
      console.error(err);
    }
  };

  // ─── Executive Architectural PDF Generator ────────────────────
  const generatePDF = async (q: ClientQuotation) => {
    const activeBrand: QuotationBranding = {
      ...DEFAULT_BRANDING,
      ...branding,
      ...(q.branding_snapshot || {}),
    };
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const accent = hexToRgb(activeBrand.accentColor || '#0F172A');

    // Top rule band
    doc.setFillColor(...accent);
    doc.rect(0, 0, pageW, 5, 'F');

    let leftHeaderX = 14;
    // Company Logo if configured
    if (activeBrand.logoUrl) {
      const logoAsset = await loadImageAsPngDataUrl(activeBrand.logoUrl);
      if (logoAsset) {
        const maxLogoH = 14;
        const maxLogoW = 28;
        const ratio = Math.min(maxLogoW / logoAsset.width, maxLogoH / logoAsset.height);
        const w = logoAsset.width * ratio;
        const h = logoAsset.height * ratio;
        doc.addImage(logoAsset.dataUrl, 'PNG', 14, 11, w, h);
        leftHeaderX = 14 + w + 4;
      }
    }

    // Company Identity (Left)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    doc.text((activeBrand.companyName || 'Company Name').toUpperCase(), leftHeaderX, 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    let compY = 20.5;
    if (activeBrand.tagline) {
      doc.text(activeBrand.tagline, leftHeaderX, compY);
      compY += 4;
    }
    if (activeBrand.address) {
      const addrLines = doc.splitTextToSize(activeBrand.address, 82);
      doc.text(addrLines, leftHeaderX, compY);
      compY += addrLines.length * 3.6;
    }
    const contactLine = [
      activeBrand.phone ? `Tel: ${activeBrand.phone}` : '',
      activeBrand.email ? activeBrand.email : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    if (contactLine) {
      doc.text(contactLine, leftHeaderX, compY);
      compY += 3.8;
    }
    const taxLine = [
      activeBrand.gstin ? `GSTIN: ${activeBrand.gstin}` : '',
      activeBrand.pan ? `PAN: ${activeBrand.pan}` : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    if (taxLine) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(51, 65, 85);
      doc.text(taxLine, leftHeaderX, compY);
      compY += 4;
    }

    // Right-Aligned Document Meta Box
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(...accent);
    doc.text('QUOTATION', pageW - 14, 16, { align: 'right' });

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Ref No: ${q.quotation_number}`, pageW - 14, 22, { align: 'right' });
    doc.text(`Date: ${new Date(q.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`, pageW - 14, 26.5, { align: 'right' });
    if (q.valid_until) {
      doc.text(`Valid Till: ${new Date(q.valid_until).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`, pageW - 14, 31, { align: 'right' });
    }
    doc.text(`SOR Basis: ${SOR_VERSION_LABEL}`, pageW - 14, q.valid_until ? 35.5 : 31, { align: 'right' });

    const dividerY = Math.max(compY + 3, 42);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(14, dividerY, pageW - 14, dividerY);

    // Client + Subject Grid
    const infoTop = dividerY + 5;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(14, infoTop, pageW - 28, 22, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('PREPARED FOR', 18, infoTop + 5);
    doc.text('PROJECT / WORK SCOPE', 112, infoTop + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(q.client_name, 18, infoTop + 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const clientMeta = [q.client_phone, q.client_email].filter(Boolean).join(' · ');
    if (clientMeta) doc.text(clientMeta, 18, infoTop + 15);
    if (q.client_address) doc.text(doc.splitTextToSize(q.client_address, 88)[0], 18, infoTop + 19.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    const subjLines = doc.splitTextToSize(q.subject || activeProject?.name || 'Civil & Allied Construction Works', 80);
    doc.text(subjLines.slice(0, 2), 112, infoTop + 10.5);
    if (typeof q.sor_adjustment_pct === 'number' && q.sor_adjustment_pct !== 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `SOR Pricing Basis: ${q.sor_adjustment_pct > 0 ? `+${q.sor_adjustment_pct}%` : `${q.sor_adjustment_pct}%`} vs SOR Benchmark`,
        112,
        infoTop + 19
      );
    }

    // Items Table
    const hasSor = q.items.some((it) => Boolean(it.sor_code));
    const headRow = hasSor
      ? [['#', 'SOR Code', 'Description of Work / Specification', 'Qty', 'Unit', 'Rate (₹)', 'Amount (₹)']]
      : [['#', 'Description of Work / Specification', 'Qty', 'Unit', 'Rate (₹)', 'Amount (₹)']];

    const bodyRows = q.items.map((it, idx) =>
      hasSor
        ? [
            idx + 1,
            it.sor_code || '—',
            it.description,
            Number(it.quantity).toLocaleString('en-IN'),
            it.unit,
            Number(it.rate).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
            Number(it.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          ]
        : [
            idx + 1,
            it.description,
            Number(it.quantity).toLocaleString('en-IN'),
            it.unit,
            Number(it.rate).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
            Number(it.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          ]
    );

    autoTable(doc, {
      startY: infoTop + 26,
      head: headRow,
      body: bodyRows,
      theme: 'grid',
      headStyles: {
        fillColor: accent,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
        cellPadding: 3,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      styles: {
        fontSize: 8.2,
        cellPadding: 2.8,
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        textColor: [30, 41, 59],
      },
      columnStyles: hasSor
        ? {
            0: { cellWidth: 8, halign: 'center' },
            1: { cellWidth: 22, font: 'courier', fontSize: 7.5 },
            2: { cellWidth: 74 },
            3: { cellWidth: 16, halign: 'right' },
            4: { cellWidth: 16, halign: 'center' },
            5: { cellWidth: 22, halign: 'right' },
            6: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
          }
        : {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 92 },
            2: { cellWidth: 18, halign: 'right' },
            3: { cellWidth: 17, halign: 'center' },
            4: { cellWidth: 22, halign: 'right' },
            5: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
          },
    });

    let curY = ((doc as any).lastAutoTable?.finalY || 120) + 6;
    if (curY > pageH - 68) {
      doc.addPage();
      curY = 18;
    }

    // Bottom Summary Grid (Left: Amount in Words + Terms | Right: Financials + E-Sign)
    const rightColX = 132;
    const rightEdge = pageW - 14;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('AMOUNT IN WORDS', 14, curY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const wordLines = doc.splitTextToSize(amountToIndianWords(q.grand_total), 106);
    doc.text(wordLines, 14, curY + 4.5);

    if (q.terms) {
      const termsTop = curY + 4.5 + wordLines.length * 4 + 3;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text('TERMS & CONDITIONS', 14, termsTop);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(71, 85, 105);
      const splitTerms = doc.splitTextToSize(q.terms, 106);
      doc.text(splitTerms, 14, termsTop + 4);
    }

    // Totals Table (Right)
    let totY = curY;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Subtotal', rightColX, totY);
    doc.text(`₹${q.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, rightEdge, totY, { align: 'right' });
    totY += 5;

    if (q.discount_amount > 0) {
      doc.text(`Discount (${q.discount_type === 'PERCENT' ? `${q.discount_value}%` : 'Flat'})`, rightColX, totY);
      doc.text(`-₹${q.discount_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, rightEdge, totY, { align: 'right' });
      totY += 5;
    }
    if (q.tax_rate > 0) {
      doc.text(`GST (${q.tax_rate}%)`, rightColX, totY);
      doc.text(`₹${q.tax_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, rightEdge, totY, { align: 'right' });
      totY += 5;
    }

    doc.setDrawColor(...accent);
    doc.setLineWidth(0.4);
    doc.line(rightColX, totY, rightEdge, totY);
    totY += 6;

    doc.setFillColor(...accent);
    doc.roundedRect(rightColX - 2, totY - 4.5, rightEdge - rightColX + 2, 8.5, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text('Grand Total', rightColX + 1, totY + 1);
    doc.text(`₹${q.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, rightEdge - 2, totY + 1, { align: 'right' });

    // Authorized Signature Block
    const sigBaseY = Math.max(totY + 26, pageH - 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(`For ${activeBrand.companyName || 'Company'}`, rightEdge, sigBaseY - 19, { align: 'right' });

    if (activeBrand.signatureUrl) {
      const sigAsset = await loadImageAsPngDataUrl(activeBrand.signatureUrl);
      if (sigAsset) {
        const maxSigW = 36;
        const maxSigH = 14;
        const ratio = Math.min(maxSigW / sigAsset.width, maxSigH / sigAsset.height);
        const w = sigAsset.width * ratio;
        const h = sigAsset.height * ratio;
        doc.addImage(sigAsset.dataUrl, 'PNG', rightEdge - w, sigBaseY - 17, w, h);
      }
    }

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.line(rightEdge - 48, sigBaseY - 1, rightEdge, sigBaseY - 1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(activeBrand.signatoryName || 'Authorized Signatory', rightEdge, sigBaseY + 3.2, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(activeBrand.signatoryTitle || 'Authorized Signatory', rightEdge, sigBaseY + 6.8, { align: 'right' });

    // Optional Attachment Page
    if (q.attachment_url) {
      const attAsset = await loadImageAsPngDataUrl(q.attachment_url);
      if (attAsset) {
        doc.addPage();
        doc.setFillColor(...accent);
        doc.rect(0, 0, pageW, 5, 'F');
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(`REFERENCE ANNEXURE · ${q.quotation_number}`, 14, 16);
        const ratio = Math.min((pageW - 28) / attAsset.width, (pageH - 42) / attAsset.height);
        doc.addImage(attAsset.dataUrl, 'PNG', 14, 24, attAsset.width * ratio, attAsset.height * ratio);
      }
    }

    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(14, pageH - 12, pageW - 14, pageH - 12);
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`${activeBrand.companyName} · ${q.quotation_number}`, 14, pageH - 7);
      doc.text(`Page ${i} of ${totalPages}`, pageW - 14, pageH - 7, { align: 'right' });
    }

    doc.save(`${q.quotation_number}_${q.client_name.replace(/\s+/g, '_')}.pdf`);
  };

  const statusStyles: Record<ClientQuotation['status'], string> = {
    DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
    SENT: 'bg-blue-50 text-blue-700 border-blue-200',
    ACCEPTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  };

  const selectedSorCount = Object.values(selectedSorCodes).filter(Boolean).length;

  return (
    <div className="space-y-4">
      {/* Executive Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          {branding.logoUrl ? (
            <img
              src={branding.logoUrl}
              alt={branding.companyName}
              className="h-10 w-10 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
            />
          ) : (
            <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Building2 size={18} />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 truncate" style={{ fontFamily: 'var(--font-display)' }}>
                {branding.companyName}
              </h3>
              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                {SOR_VERSION_LABEL}
              </span>
              {branding.signatureUrl && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  E-Sign Ready
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {branding.gstin ? `GSTIN ${branding.gstin}` : 'Configure your Company Label & Authorized E-Sign for SOR Quotations'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleOpenBranding}
            className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-bold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <PenTool size={13} className="text-slate-600" />
            <span>Company Label & E-Sign</span>
          </button>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-colors inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus size={14} />
            <span>New Quotation</span>
          </button>
        </div>
      </div>

      {/* Quotations Register */}
      {loading ? (
        <div className="flex items-center justify-center h-44">
          <div className="size-7 rounded-full border-3 border-slate-900 border-t-transparent animate-spin" />
        </div>
      ) : quotations.length === 0 ? (
        <div className="p-10 text-center bg-white rounded-2xl border border-slate-200">
          <FileText size={34} className="mx-auto text-slate-300 mb-3" />
          <p className="text-sm font-bold text-slate-900">No Quotations Yet</p>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Build SOR-indexed quotations with your company label and authorized e-signature.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Create SOR Quotation
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs divide-y divide-slate-100">
          {quotations.map((q) => {
            const sorCount = q.items.filter((i) => Boolean(i.sor_code)).length;
            return (
              <div
                key={q.id}
                className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold text-slate-900">{q.quotation_number}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${statusStyles[q.status] || statusStyles.DRAFT}`}>
                      {q.status}
                    </span>
                    {sorCount > 0 && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        {sorCount} SOR Items
                      </span>
                    )}
                    <span className="text-[11px] text-slate-400 font-medium">
                      {new Date(q.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {q.client_name}
                    {q.subject ? <span className="font-medium text-slate-500"> · {q.subject}</span> : null}
                  </p>
                  <p className="text-xs text-slate-500">
                    {q.items.length} item{q.items.length !== 1 ? 's' : ''}
                    {q.client_phone ? ` · ${q.client_phone}` : ''}
                    {q.valid_until ? ` · Valid till ${new Date(q.valid_until).toLocaleDateString('en-IN')}` : ''}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                  <div className="text-left sm:text-right">
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      ₹{q.grand_total.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-slate-400 font-medium">Incl. {q.tax_rate}% GST</p>
                  </div>

                  <div className="flex items-center gap-1">
                    <select
                      value={q.status}
                      onChange={(e) => handleUpdateStatus(q, e.target.value as any)}
                      className="text-[11px] font-semibold bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-slate-700 focus:outline-none focus:border-slate-900"
                    >
                      <option value="DRAFT">Draft</option>
                      <option value="SENT">Sent</option>
                      <option value="ACCEPTED">Accepted</option>
                      <option value="REJECTED">Rejected</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setPreviewQuote(q)}
                      title="Preview Executive Document"
                      className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      <Eye size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomizeDocQuote(q)}
                      title="Customize Document Layout / Excel-Simple Editor"
                      className="p-2 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <PenTool size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => generatePDF(q)}
                      title="Download Executive PDF"
                      className="p-2 text-[#2648E7] hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Download size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(q)}
                      title="Edit Quotation"
                      className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(q.id)}
                      title="Delete Quotation"
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ─── MODAL: CREATE / EDIT QUOTATION (SOR-POWERED) ────────────────── */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900" style={{ fontFamily: 'var(--font-display)' }}>
                  {editingQuote ? `Edit ${editingQuote.quotation_number}` : 'New SOR Quotation'}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">
                  Company Header: {branding.companyName} · {SOR_VERSION_LABEL}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 hover:bg-slate-200/70 rounded-lg text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-5 flex-1">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-semibold">
                  {formError}
                </div>
              )}

              {/* Client & Reference Block */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Client / Organization *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Horizon Infra Developers"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Work Scope / Subject
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. G+4 RCC Structure & Finishing Works"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Client Phone
                  </label>
                  <input
                    type="text"
                    placeholder="+91 98765 43210"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Client Site / Address
                  </label>
                  <input
                    type="text"
                    placeholder="Plot 14, Sector 45"
                    value={clientAddress}
                    onChange={(e) => setClientAddress(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    required
                    value={quoteDate}
                    onChange={(e) => setQuoteDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Client Email
                  </label>
                  <input
                    type="email"
                    placeholder="billing@client.com"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as any)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-900"
                  >
                    <option value="DRAFT">Draft</option>
                    <option value="SENT">Sent</option>
                    <option value="ACCEPTED">Accepted</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                </div>
              </div>

              {/* SOR Adjustment & Quick Pick Toolbar */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">Schedule of Rates (SOR) Pricing & Line Items</p>
                    <p className="text-[11px] text-slate-500">Pick standardized SOR specifications or adjust % above/below SOR</p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setShowSorPicker(true)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BookOpen size={13} /> Pick from Current SOR
                    </button>
                    <button
                      type="button"
                      onClick={addItemRow}
                      className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 text-xs font-bold rounded-xl inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={13} /> Custom Row
                    </button>
                  </div>
                </div>

                {/* SOR Percentage Tender Adjustment Pills */}
                <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-200/70">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">SOR Variance:</span>
                  {[-5, 0, 5, 10, 15].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applySorFactor(pct)}
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        sorAdjustmentPct === pct
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {pct === 0 ? 'At Par (0%)' : pct > 0 ? `+${pct}% Above SOR` : `${pct}% Below SOR`}
                    </button>
                  ))}
                  <div className="flex items-center gap-1 ml-auto">
                    <span className="text-[10px] text-slate-500 font-semibold">Custom %:</span>
                    <input
                      type="number"
                      step="0.5"
                      value={sorAdjustmentPct}
                      onChange={(e) => applySorFactor(Number(e.target.value) || 0)}
                      className="w-16 px-2 py-0.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 text-right"
                    />
                  </div>
                </div>

                {/* Line Items Editor */}
                <div className="space-y-2">
                  {items.map((it, idx) => {
                    const sorDiffPct =
                      it.sor_rate && it.sor_rate > 0
                        ? Math.round(((Number(it.rate) - it.sor_rate) / it.sor_rate) * 1000) / 10
                        : null;

                    return (
                      <div key={idx} className="p-3 bg-white border border-slate-200 rounded-xl space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-bold text-slate-400">ITEM {idx + 1}</span>
                            {it.sor_code && (
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                {it.sor_code}
                              </span>
                            )}
                            {sorDiffPct !== null && (
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                  sorDiffPct === 0
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : sorDiffPct > 0
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-blue-50 text-blue-700'
                                }`}
                              >
                                {sorDiffPct === 0
                                  ? 'At SOR'
                                  : `${sorDiffPct > 0 ? `+${sorDiffPct}%` : `${sorDiffPct}%`} vs SOR (₹${it.sor_rate})`}
                              </span>
                            )}
                          </div>
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeItemRow(idx)}
                              className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>

                        <textarea
                          rows={2}
                          required
                          placeholder="Item description & specification..."
                          value={it.description}
                          onChange={(e) => handleItemChange(idx, 'description', e.target.value)}
                          className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-900"
                        />

                        <div className="grid grid-cols-4 gap-2 items-center">
                          <div>
                            <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Qty</label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              required
                              value={it.quantity || ''}
                              onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Unit</label>
                            <select
                              value={it.unit}
                              onChange={(e) => handleItemChange(idx, 'unit', e.target.value)}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-800"
                            >
                              <option value="cum">cum</option>
                              <option value="sqm">sqm</option>
                              <option value="sqft">sqft</option>
                              <option value="Cft">Cft</option>
                              <option value="kg">kg</option>
                              <option value="Tonnes">Tonnes</option>
                              <option value="bags">bags</option>
                              <option value="Running meter">Running meter</option>
                              <option value="nos">nos</option>
                              <option value="set">set</option>
                              <option value="Ltr">Ltr</option>
                              <option value="lumpsum">lumpsum</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Rate (₹)</label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              required
                              value={it.rate || ''}
                              onChange={(e) => handleItemChange(idx, 'rate', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                            />
                          </div>
                          <div className="text-right">
                            <span className="block text-[9px] font-bold uppercase text-slate-400 mb-0.5">Amount</span>
                            <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                              ₹{(Number(it.quantity || 0) * Number(it.rate || 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tax, Discount & Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div className="space-y-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      Terms & Conditions
                    </label>
                    <textarea
                      rows={4}
                      value={terms}
                      onChange={(e) => setTerms(e.target.value)}
                      className="w-full p-2.5 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-slate-900"
                    />
                  </div>
                  <ChallanCameraUpload
                    label="Reference Drawing / Annex Photo (Optional)"
                    helperText="Appends as Annexure page in PDF"
                    value={attachmentFile}
                    currentUrl={attachmentUrl}
                    onChange={(file, previewUrl) => {
                      setAttachmentFile(file);
                      if (!file && !previewUrl) setAttachmentUrl('');
                    }}
                  />
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Discount</label>
                      <div className="flex gap-1.5">
                        <select
                          value={discountType}
                          onChange={(e) => setDiscountType(e.target.value as any)}
                          className="w-20 p-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold"
                        >
                          <option value="FIXED">Flat</option>
                          <option value="PERCENT">%</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={discountValue}
                          onChange={(e) => setDiscountValue(Number(e.target.value))}
                          className="flex-1 min-w-0 p-2 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">GST Rate</label>
                      <select
                        value={taxRate}
                        onChange={(e) => setTaxRate(Number(e.target.value))}
                        className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                      >
                        <option value={0}>0% Exempt</option>
                        <option value={5}>5% GST</option>
                        <option value={12}>12% GST</option>
                        <option value={18}>18% GST</option>
                        <option value={28}>28% GST</option>
                      </select>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span className="font-semibold tabular-nums">₹{subtotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                    </div>
                    {discountAmount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Discount</span>
                        <span className="font-semibold text-rose-600 tabular-nums">-₹{discountAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                      </div>
                    )}
                    {taxRate > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>GST ({taxRate}%)</span>
                        <span className="font-semibold tabular-nums">₹{taxAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center text-sm font-black text-slate-900 pt-2 border-t border-slate-300">
                      <span>Grand Total</span>
                      <span className="tabular-nums">₹{grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                    </div>
                    <p className="text-[10px] text-slate-500 font-medium">{amountToIndianWords(grandTotal)}</p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleOpenBranding}
                  className="text-xs font-bold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <PenTool size={12} /> Edit Company Label & E-Sign
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'Saving...' : editingQuote ? 'Save Changes' : 'Create Quotation'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: PICK ITEMS FROM CURRENT SOR CATALOG ──────────────────── */}
      {showSorPicker && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900">{SOR_VERSION_LABEL}</h4>
                <p className="text-[11px] text-slate-500">Select items to insert at standardized schedule rates</p>
              </div>
              <button type="button" onClick={() => setShowSorPicker(false)} className="p-1 hover:bg-slate-200 rounded-lg cursor-pointer">
                <X size={17} />
              </button>
            </div>

            <div className="p-3.5 border-b border-slate-200 space-y-2.5">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search SOR code, work item (e.g. M25, TMT, brickwork, tile, CPVC)..."
                  value={sorSearch}
                  onChange={(e) => setSorSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-slate-900"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 hide-scrollbar">
                {SOR_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSorCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap border cursor-pointer transition-colors ${
                      sorCategory === cat
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredSorCatalog.map((sor: SorScheduleItem) => {
                const checked = Boolean(selectedSorCodes[sor.sorCode]);
                return (
                  <label
                    key={sor.sorCode}
                    className={`flex items-start gap-3 p-3.5 cursor-pointer transition-colors ${
                      checked ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedSorCodes((p) => ({ ...p, [sor.sorCode]: !p[sor.sorCode] }))
                      }
                      className="mt-0.5 size-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {sor.sorCode}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500">{sor.category}</span>
                      </div>
                      <p className="text-xs font-medium text-slate-800 mt-1 leading-snug">{sor.description}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-extrabold text-slate-900 tabular-nums">
                        ₹{sor.rate.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[10px] text-slate-500">per {sor.unit}</p>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">
                {selectedSorCount} item{selectedSorCount !== 1 ? 's' : ''} selected
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowSorPicker(false)}
                  className="px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedSorCount === 0}
                  onClick={handleAddSelectedSorItems}
                  className="px-4 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-xl disabled:opacity-40 cursor-pointer"
                >
                  Insert Selected ({selectedSorCount})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: COMPANY LABEL & E-SIGNATURE SETUP ────────────────────── */}
      {showBrandingModal && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900" style={{ fontFamily: 'var(--font-display)' }}>
                  Company Letterhead & Authorized E-Sign
                </h3>
                <p className="text-[11px] text-slate-500">
                  Saved permanently for all official quotations & generated PDFs
                </p>
              </div>
              <button type="button" onClick={() => setShowBrandingModal(false)} className="p-1.5 hover:bg-slate-200/70 rounded-lg cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveBranding} className="p-5 overflow-y-auto space-y-4 flex-1">
              {brandSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2">
                  <Check size={15} /> Company Label & E-Signature saved cleanly!
                </div>
              )}

              {/* Company Logo + Accent Swatch */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70">
                <div className="flex items-center gap-3">
                  {brandDraft.logoUrl ? (
                    <img
                      src={brandDraft.logoUrl}
                      alt="Company Logo"
                      className="h-14 w-14 rounded-xl object-contain bg-white border border-slate-200 p-1"
                    />
                  ) : (
                    <div className="h-14 w-14 rounded-xl bg-white border border-dashed border-slate-300 flex items-center justify-center text-slate-400">
                      <Building2 size={20} />
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-bold text-slate-900">Company Logo / Mark</p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <label className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg text-[11px] font-bold text-slate-700 cursor-pointer inline-flex items-center gap-1">
                        <Upload size={11} /> {logoUploading ? 'Uploading...' : 'Upload Logo'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleLogoFileChange(e.target.files?.[0] || null)}
                        />
                      </label>
                      {brandDraft.logoUrl && (
                        <button
                          type="button"
                          onClick={() => setBrandDraft((p) => ({ ...p, logoUrl: '' }))}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Document Accent</p>
                  <div className="flex items-center gap-2">
                    {BRAND_ACCENTS.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() => setBrandDraft((p) => ({ ...p, accentColor: sw.hex }))}
                        className={`size-6 rounded-full border-2 transition-transform cursor-pointer ${
                          brandDraft.accentColor === sw.hex ? 'border-slate-900 scale-110 ring-2 ring-slate-300' : 'border-white shadow-xs'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={brandDraft.companyName}
                    onChange={(e) => setBrandDraft((p) => ({ ...p, companyName: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Subtitle / Trade Specialization
                  </label>
                  <input
                    type="text"
                    placeholder="Engineers, Builders & Civil Contractors"
                    value={brandDraft.tagline}
                    onChange={(e) => setBrandDraft((p) => ({ ...p, tagline: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    placeholder="27AABCU9603R1ZM"
                    value={brandDraft.gstin}
                    onChange={(e) => setBrandDraft((p) => ({ ...p, gstin: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono uppercase text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    PAN / Reg No.
                  </label>
                  <input
                    type="text"
                    placeholder="AABCU9603R"
                    value={brandDraft.pan}
                    onChange={(e) => setBrandDraft((p) => ({ ...p, pan: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono uppercase text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Office Phone
                  </label>
                  <input
                    type="text"
                    placeholder="+91 98765 43210"
                    value={brandDraft.phone}
                    onChange={(e) => setBrandDraft((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Official Email
                  </label>
                  <input
                    type="email"
                    placeholder="tenders@company.in"
                    value={brandDraft.email}
                    onChange={(e) => setBrandDraft((p) => ({ ...p, email: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Registered Office Address
                </label>
                <input
                  type="text"
                  placeholder="Suite 402, Business Plaza, Mumbai 400001"
                  value={brandDraft.address}
                  onChange={(e) => setBrandDraft((p) => ({ ...p, address: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-900"
                />
              </div>

              {/* Authorized E-Sign Section */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">Authorized Electronic Signature (E-Sign)</p>
                    <p className="text-[11px] text-slate-500">Sign smoothly below or upload your official signature / stamp PNG</p>
                  </div>
                  <div className="inline-flex bg-white border border-slate-200 p-0.5 rounded-lg text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setSigTab('draw')}
                      className={`px-2.5 py-1 rounded-md cursor-pointer ${sigTab === 'draw' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                    >
                      Draw E-Sign
                    </button>
                    <button
                      type="button"
                      onClick={() => setSigTab('upload')}
                      className={`px-2.5 py-1 rounded-md cursor-pointer ${sigTab === 'upload' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                    >
                      Upload Image
                    </button>
                  </div>
                </div>

                {sigTab === 'draw' ? (
                  <div className="space-y-1.5">
                    <div className="relative bg-white border border-slate-300 rounded-xl overflow-hidden">
                      <canvas
                        ref={sigCanvasRef}
                        width={560}
                        height={140}
                        onPointerDown={handleSigPointerDown}
                        onPointerMove={handleSigPointerMove}
                        onPointerUp={handleSigPointerUp}
                        onPointerCancel={handleSigPointerUp}
                        className="w-full h-32 touch-none cursor-crosshair block"
                      />
                      {!hasDrawnSig && (
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-300 font-medium">
                          Draw signature here
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">
                        {brandDraft.signatureUrl && !hasDrawnSig ? 'Current saved e-sign remains active unless redrawn' : 'Mouse or touch signature'}
                      </span>
                      <button
                        type="button"
                        onClick={clearSigCanvas}
                        className="text-slate-600 hover:text-slate-900 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw size={11} /> Clear Pad
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 bg-white p-3 rounded-xl border border-slate-200">
                    {brandDraft.signatureUrl ? (
                      <img
                        src={brandDraft.signatureUrl}
                        alt="E-Signature"
                        className="h-14 max-w-[160px] object-contain border border-slate-100 rounded bg-white p-1"
                      />
                    ) : (
                      <div className="h-14 w-36 rounded border border-dashed border-slate-300 flex items-center justify-center text-[11px] text-slate-400">
                        No e-sign uploaded
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1">
                        <Upload size={12} /> Choose Image
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleSigImageUpload(e.target.files?.[0] || null)}
                        />
                      </label>
                      {brandDraft.signatureUrl && (
                        <button
                          type="button"
                          onClick={() => setBrandDraft((p) => ({ ...p, signatureUrl: '' }))}
                          className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      Signatory Name
                    </label>
                    <input
                      type="text"
                      value={brandDraft.signatoryName}
                      onChange={(e) => setBrandDraft((p) => ({ ...p, signatoryName: e.target.value }))}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      Signatory Designation
                    </label>
                    <input
                      type="text"
                      value={brandDraft.signatoryTitle}
                      onChange={(e) => setBrandDraft((p) => ({ ...p, signatoryTitle: e.target.value }))}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowBrandingModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={brandSaving}
                  className="px-5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {brandSaving ? 'Saving...' : 'Save Label & E-Sign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: LIVE EXECUTIVE A4 QUOTATION PREVIEW ──────────────────── */}
      {previewQuote && (() => {
        const docBrand: QuotationBranding = {
          ...DEFAULT_BRANDING,
          ...branding,
          ...(previewQuote.branding_snapshot || {}),
        };
        const accentHex = docBrand.accentColor || '#0F172A';
        const hasSor = previewQuote.items.some((it) => Boolean(it.sor_code));

        return (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-6 bg-slate-950/70 backdrop-blur-xs">
            <div className="bg-slate-100 w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
              <div className="px-4 sm:px-6 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-mono font-bold text-slate-900">{previewQuote.quotation_number}</span>
                  <span className="text-xs text-slate-500 truncate">Document Preview</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => generatePDF(previewQuote)}
                    className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download size={13} /> Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewQuote(null)}
                    className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="p-3 sm:p-6 overflow-y-auto flex-1">
                {/* Crisp A4 Document Sheet */}
                <div className="bg-white max-w-3xl mx-auto shadow-md border border-slate-200 rounded-sm overflow-hidden">
                  <div className="h-2" style={{ backgroundColor: accentHex }} />
                  <div className="p-6 sm:p-10 space-y-6 text-slate-900">
                    {/* Letterhead */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
                      <div className="flex items-start gap-3.5">
                        {docBrand.logoUrl && (
                          <img
                            src={docBrand.logoUrl}
                            alt={docBrand.companyName}
                            className="h-14 w-20 object-contain shrink-0"
                          />
                        )}
                        <div>
                          <h1 className="text-lg font-black tracking-tight uppercase text-slate-900">
                            {docBrand.companyName}
                          </h1>
                          {docBrand.tagline && (
                            <p className="text-xs text-slate-500 font-medium">{docBrand.tagline}</p>
                          )}
                          {docBrand.address && (
                            <p className="text-[11px] text-slate-500 mt-1 max-w-sm">{docBrand.address}</p>
                          )}
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {[docBrand.phone, docBrand.email].filter(Boolean).join('  |  ')}
                          </p>
                          {(docBrand.gstin || docBrand.pan) && (
                            <p className="text-[11px] font-mono font-bold text-slate-700 mt-1">
                              {[docBrand.gstin ? `GSTIN: ${docBrand.gstin}` : '', docBrand.pan ? `PAN: ${docBrand.pan}` : '']
                                .filter(Boolean)
                                .join('  |  ')}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="sm:text-right shrink-0">
                        <p className="text-xl font-black tracking-wider uppercase" style={{ color: accentHex }}>
                          QUOTATION
                        </p>
                        <div className="mt-1.5 space-y-0.5 text-xs text-slate-600">
                          <p>
                            Ref: <span className="font-mono font-bold text-slate-900">{previewQuote.quotation_number}</span>
                          </p>
                          <p>Date: {new Date(previewQuote.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                          {previewQuote.valid_until && (
                            <p>Valid Till: {new Date(previewQuote.valid_until).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                          )}
                          <p className="text-[10px] text-slate-400 font-mono">{SOR_VERSION_LABEL}</p>
                        </div>
                      </div>
                    </div>

                    {/* Client & Scope Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Prepared For</p>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">{previewQuote.client_name}</p>
                        {(previewQuote.client_phone || previewQuote.client_email) && (
                          <p className="text-xs text-slate-600 mt-0.5">
                            {[previewQuote.client_phone, previewQuote.client_email].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        {previewQuote.client_address && (
                          <p className="text-xs text-slate-500 mt-0.5">{previewQuote.client_address}</p>
                        )}
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Project / Scope</p>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">
                          {previewQuote.subject || activeProject?.name || 'Civil & Construction Works'}
                        </p>
                        {typeof previewQuote.sor_adjustment_pct === 'number' && previewQuote.sor_adjustment_pct !== 0 && (
                          <p className="text-xs text-slate-600 mt-1">
                            SOR Basis: {previewQuote.sor_adjustment_pct > 0 ? `+${previewQuote.sor_adjustment_pct}%` : `${previewQuote.sor_adjustment_pct}%`} vs Benchmark
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Specification Table */}
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="text-white" style={{ backgroundColor: accentHex }}>
                            <th className="py-2.5 px-3 text-center w-10">#</th>
                            {hasSor && <th className="py-2.5 px-3 w-28">SOR Code</th>}
                            <th className="py-2.5 px-3">Work Description / Specification</th>
                            <th className="py-2.5 px-3 text-right w-16">Qty</th>
                            <th className="py-2.5 px-3 text-center w-16">Unit</th>
                            <th className="py-2.5 px-3 text-right w-24">Rate (₹)</th>
                            <th className="py-2.5 px-3 text-right w-28">Amount (₹)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {previewQuote.items.map((it, i) => (
                            <tr key={i} className={i % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                              <td className="py-2.5 px-3 text-center text-slate-500">{i + 1}</td>
                              {hasSor && (
                                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">{it.sor_code || '—'}</td>
                              )}
                              <td className="py-2.5 px-3 text-slate-800 font-medium leading-snug">{it.description}</td>
                              <td className="py-2.5 px-3 text-right tabular-nums">{Number(it.quantity).toLocaleString('en-IN')}</td>
                              <td className="py-2.5 px-3 text-center text-slate-600">{it.unit}</td>
                              <td className="py-2.5 px-3 text-right tabular-nums">
                                {Number(it.rate).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                                {Number(it.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Summary & Signatory */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 pt-2">
                      <div className="sm:col-span-7 space-y-3">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Amount in Words</p>
                          <p className="text-xs font-bold text-slate-900 mt-0.5">{amountToIndianWords(previewQuote.grand_total)}</p>
                        </div>
                        {previewQuote.terms && (
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Terms & Conditions</p>
                            <p className="text-[11px] text-slate-600 whitespace-pre-line mt-1 leading-relaxed">
                              {previewQuote.terms}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-5 flex flex-col justify-between space-y-6">
                        <div className="space-y-1.5 text-xs">
                          <div className="flex justify-between text-slate-600">
                            <span>Subtotal</span>
                            <span className="tabular-nums font-semibold">₹{previewQuote.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                          </div>
                          {previewQuote.discount_amount > 0 && (
                            <div className="flex justify-between text-slate-600">
                              <span>Discount</span>
                              <span className="tabular-nums text-rose-600">-₹{previewQuote.discount_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {previewQuote.tax_rate > 0 && (
                            <div className="flex justify-between text-slate-600">
                              <span>GST ({previewQuote.tax_rate}%)</span>
                              <span className="tabular-nums font-semibold">₹{previewQuote.tax_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          <div
                            className="flex justify-between items-center text-white px-3 py-2 rounded font-bold text-sm mt-2"
                            style={{ backgroundColor: accentHex }}
                          >
                            <span>Grand Total</span>
                            <span className="tabular-nums">₹{previewQuote.grand_total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                          </div>
                        </div>

                        <div className="pt-4 text-right">
                          <p className="text-[11px] text-slate-500">For {docBrand.companyName}</p>
                          <div className="h-14 flex items-end justify-end my-1">
                            {docBrand.signatureUrl ? (
                              <img
                                src={docBrand.signatureUrl}
                                alt="Authorized E-Sign"
                                className="max-h-14 max-w-[160px] object-contain"
                              />
                            ) : (
                              <span className="text-[11px] italic text-slate-300">Digital E-Sign Not Set</span>
                            )}
                          </div>
                          <div className="border-t border-slate-300 pt-1 inline-block min-w-[170px]">
                            <p className="text-xs font-bold text-slate-900">{docBrand.signatoryName || 'Authorized Signatory'}</p>
                            <p className="text-[10px] text-slate-500">{docBrand.signatoryTitle || 'Authorized Signatory'}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {customizeDocQuote && (
        <UnifiedDocumentEditorModal
          isOpen={Boolean(customizeDocQuote)}
          onClose={() => setCustomizeDocQuote(null)}
          docType="QUOTATION"
          entityId={customizeDocQuote.id}
          title={`Customize Quotation — ${customizeDocQuote.quotation_number}`}
          payload={mapQuotationToDocumentPayload(customizeDocQuote)}
          isFinalized={customizeDocQuote.status === 'ACCEPTED'}
        />
      )}
    </div>
  );
}
