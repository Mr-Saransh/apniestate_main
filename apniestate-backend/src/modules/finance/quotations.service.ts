import fs from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { getCompanySettingJson, setCompanySettingJson } from "@/lib/company-settings";

const QUOTATIONS_SETTING_KEY = "CLIENT_QUOTATIONS";

export interface StoredQuotationItem {
  id: string;
  sor_code: string | null;
  sor_rate: number | null;
  category: string | null;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
}

export interface StoredQuotation {
  id: string;
  quotation_number: string;
  project_id: string | null;
  company_id: string;
  created_by: string;
  created_by_name: string;
  client_name: string;
  client_email: string | null;
  client_phone: string | null;
  client_address: string | null;
  date: string;
  valid_until: string | null;
  status: string;
  subject: string | null;
  sor_adjustment_pct: number;
  branding_snapshot: any;
  items: StoredQuotationItem[];
  subtotal: number;
  discount_type: string;
  discount_value: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  grand_total: number;
  terms: string;
  notes: string;
  attachment_url: string | null;
  created_at: string;
  updated_at: string;
}

async function readLegacyDiskQuotationsForCompany(companyId: string): Promise<StoredQuotation[]> {
  try {
    const legacyPath = path.join(process.cwd(), "data", "client_quotations.json");
    const raw = await fs.readFile(legacyPath, "utf-8");
    const parsed = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((q) => q && (!q.company_id || q.company_id === companyId));
  } catch {
    return [];
  }
}

export async function listCompanyQuotations(
  companyId: string,
  filters?: { projectId?: string | null; status?: string | null }
): Promise<StoredQuotation[]> {
  const existingSetting = await prisma.companySetting.findUnique({
    where: { company_id_key: { company_id: companyId, key: QUOTATIONS_SETTING_KEY } },
  });

  let rows: StoredQuotation[];
  if (existingSetting?.value) {
    rows = await getCompanySettingJson<StoredQuotation[]>(companyId, QUOTATIONS_SETTING_KEY, []);
  } else {
    // Seamless read-only migration if local legacy JSON file exists (never writes to filesystem)
    const legacy = await readLegacyDiskQuotationsForCompany(companyId);
    rows = legacy;
    if (legacy.length > 0) {
      await setCompanySettingJson(companyId, QUOTATIONS_SETTING_KEY, legacy, "Migrated company client quotations").catch(() => {});
    }
  }

  let list = Array.isArray(rows) ? rows : [];
  if (filters?.projectId) {
    list = list.filter((q) => q.project_id === filters.projectId);
  }
  if (filters?.status) {
    list = list.filter((q) => q.status === filters.status);
  }
  return list;
}

export async function getCompanyQuotationById(companyId: string, id: string): Promise<StoredQuotation | null> {
  const all = await listCompanyQuotations(companyId);
  return all.find((q) => q.id === id) || null;
}

export function computeServerQuotationTotals(
  items: any[],
  discountType: string,
  discountValue: number,
  taxRate: number
) {
  const normalizedItems: StoredQuotationItem[] = items.map((it: any, idx: number) => {
    const quantity = Number(it.quantity || 0);
    const rate = Number(it.rate || 0);
    return {
      id: it.id || `item_${idx + 1}`,
      sor_code: it.sor_code || null,
      sor_rate: it.sor_rate !== undefined && it.sor_rate !== null ? Number(it.sor_rate) : null,
      category: it.category || null,
      description: String(it.description || ""),
      quantity,
      unit: String(it.unit || "nos"),
      rate,
      amount: quantity * rate,
    };
  });

  const subtotal = normalizedItems.reduce((sum, it) => sum + it.amount, 0);
  const rawDiscount =
    discountType === "PERCENT"
      ? subtotal * ((Number(discountValue) || 0) / 100)
      : Number(discountValue) || 0;
  const discountAmount = Math.max(0, Math.min(subtotal, rawDiscount));
  const taxable = Math.max(0, subtotal - discountAmount);
  const resolvedTaxRate = Number(taxRate || 0);
  const taxAmount = (taxable * resolvedTaxRate) / 100;
  const grandTotal = taxable + taxAmount;

  return {
    items: normalizedItems,
    subtotal,
    discountAmount,
    taxRate: resolvedTaxRate,
    taxAmount,
    grandTotal,
  };
}

export async function createCompanyQuotation(params: {
  companyId: string;
  userId: string;
  userName: string;
  body: any;
}): Promise<StoredQuotation> {
  const { companyId, userId, userName, body } = params;
  const existing = await listCompanyQuotations(companyId);

  const count = existing.length + 1;
  const quoteNum =
    body.quotation_number || `QTN-${new Date().getFullYear()}-${String(count).padStart(3, "0")}`;

  const discountType = body.discount_type || "FIXED";
  const discountValue = Number(body.discount_value || 0);
  const calc = computeServerQuotationTotals(body.items, discountType, discountValue, Number(body.tax_rate ?? 0));

  const newQuote: StoredQuotation = {
    id: `qtn_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    quotation_number: quoteNum,
    project_id: body.project_id || null,
    company_id: companyId,
    created_by: userId,
    created_by_name: userName || "User",
    client_name: String(body.client_name).trim(),
    client_email: body.client_email || null,
    client_phone: body.client_phone || null,
    client_address: body.client_address || null,
    date: body.date || new Date().toISOString().split("T")[0],
    valid_until: body.valid_until || null,
    status: body.status || "DRAFT",
    subject: body.subject || null,
    sor_adjustment_pct: Number(body.sor_adjustment_pct || 0),
    branding_snapshot: body.branding_snapshot || null,
    items: calc.items,
    subtotal: calc.subtotal,
    discount_type: discountType,
    discount_value: discountValue,
    discount_amount: calc.discountAmount,
    tax_rate: calc.taxRate,
    tax_amount: calc.taxAmount,
    grand_total: calc.grandTotal,
    terms:
      body.terms ||
      "1. Payment terms: 50% advance, balance on completion.\n2. Validity: 15 days from date of issue.",
    notes: body.notes || "",
    attachment_url: body.attachment_url || null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const nextList = [newQuote, ...existing];
  await setCompanySettingJson(companyId, QUOTATIONS_SETTING_KEY, nextList, "Company client quotations");
  return newQuote;
}

export async function updateCompanyQuotation(
  companyId: string,
  id: string,
  body: any
): Promise<StoredQuotation | null> {
  const all = await listCompanyQuotations(companyId);
  const idx = all.findIndex((q) => q.id === id);
  if (idx === -1) return null;

  const existing = all[idx];
  const rawItems = Array.isArray(body.items) ? body.items : existing.items;
  const discountType = body.discount_type !== undefined ? body.discount_type : existing.discount_type;
  const discountValue =
    body.discount_value !== undefined ? Number(body.discount_value) : existing.discount_value;
  const taxRate = body.tax_rate !== undefined ? Number(body.tax_rate) : existing.tax_rate;

  const calc = computeServerQuotationTotals(rawItems, discountType, discountValue, taxRate);

  const updated: StoredQuotation = {
    ...existing,
    ...body,
    id: existing.id,
    company_id: companyId,
    items: calc.items,
    subtotal: calc.subtotal,
    discount_type: discountType,
    discount_value: discountValue,
    discount_amount: calc.discountAmount,
    tax_rate: calc.taxRate,
    tax_amount: calc.taxAmount,
    grand_total: calc.grandTotal,
    updated_at: new Date().toISOString(),
  };

  all[idx] = updated;
  await setCompanySettingJson(companyId, QUOTATIONS_SETTING_KEY, all, "Company client quotations");
  return updated;
}

export async function deleteCompanyQuotation(companyId: string, id: string): Promise<boolean> {
  const all = await listCompanyQuotations(companyId);
  const filtered = all.filter((q) => q.id !== id);
  if (filtered.length === all.length) return false;
  await setCompanySettingJson(companyId, QUOTATIONS_SETTING_KEY, filtered, "Company client quotations");
  return true;
}
