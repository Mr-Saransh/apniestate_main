import { prisma } from "@/lib/prisma";
import { getCompanySettingJson } from "@/lib/company-settings";

export type UnifiedDocType =
  | "ORG_DEFAULT"
  | "QUOTATION"
  | "SALARY_SLIP"
  | "PAYMENT_RECEIPT"
  | "EXPENSE_RECEIPT"
  | "INVOICE";

export type UnifiedSectionId =
  | "header"
  | "meta"
  | "table"
  | "totals"
  | "custom_blocks"
  | "notes_terms"
  | "signatory_footer";

export interface UnifiedDocumentColumn {
  key: string;
  label: string;
  widthPct: number;
  align?: "left" | "center" | "right";
}

export interface UnifiedDocumentRow {
  id: string;
  cells: string[];
  isCustom?: boolean;
  locked?: boolean;
}

export interface UnifiedDocumentBlock {
  id: string;
  title?: string;
  content: string;
  align?: "left" | "center" | "right";
}

export interface UnifiedDocumentTemplateConfig {
  companyName: string;
  tagline: string;
  companyAddress: string;
  contactPhone: string;
  contactEmail: string;
  gstin: string;
  logoUrl: string;
  signatoryLabel: string;
  signatoryName: string;
  signatoryImage: string;
  accentColor: string;
  docHeading: string;
  docSubheading: string;
  headerAlign: "left" | "center";
  fontSize: "sm" | "md" | "lg";
  columns: UnifiedDocumentColumn[];
  extraRows: UnifiedDocumentRow[];
  customBlocks: UnifiedDocumentBlock[];
  notesText: string;
  termsText: string;
  footerText: string;
  sectionOrder: UnifiedSectionId[];
}

export const SUPPORTED_DOC_TYPES: UnifiedDocType[] = [
  "ORG_DEFAULT",
  "QUOTATION",
  "SALARY_SLIP",
  "PAYMENT_RECEIPT",
  "EXPENSE_RECEIPT",
  "INVOICE",
];

const DEFAULT_SECTION_ORDER: UnifiedSectionId[] = [
  "header",
  "meta",
  "table",
  "totals",
  "custom_blocks",
  "notes_terms",
  "signatory_footer",
];

const HEADING_DEFAULTS: Record<UnifiedDocType, { heading: string; subheading: string; columns: UnifiedDocumentColumn[]; terms: string }> = {
  ORG_DEFAULT: {
    heading: "BUSINESS DOCUMENT",
    subheading: "",
    columns: [
      { key: "item", label: "Description", widthPct: 50, align: "left" },
      { key: "qty", label: "Qty", widthPct: 15, align: "right" },
      { key: "rate", label: "Rate", widthPct: 15, align: "right" },
      { key: "amount", label: "Amount", widthPct: 20, align: "right" },
    ],
    terms: "",
  },
  QUOTATION: {
    heading: "COST ESTIMATE / QUOTATION",
    subheading: "Construction & Civil Works Proposal",
    columns: [
      { key: "item", label: "Item / Scope of Work", widthPct: 48, align: "left" },
      { key: "qty", label: "Qty / Unit", widthPct: 16, align: "right" },
      { key: "rate", label: "Rate (₹)", widthPct: 16, align: "right" },
      { key: "amount", label: "Amount (₹)", widthPct: 20, align: "right" },
    ],
    terms: "1. Quotation valid for 15 days from issue date.\n2. Applicable taxes extra at statutory rate.\n3. Any extra work outside BoQ scope will be billed separately upon approval.",
  },
  SALARY_SLIP: {
    heading: "PAYSLIP / SALARY VOUCHER",
    subheading: "Monthly Remuneration Statement",
    columns: [
      { key: "component", label: "Earnings / Deductions", widthPct: 55, align: "left" },
      { key: "type", label: "Category", widthPct: 20, align: "center" },
      { key: "amount", label: "Amount (₹)", widthPct: 25, align: "right" },
    ],
    terms: "This payslip reflects verified payroll disbursement recorded in the organization payroll ledger.",
  },
  PAYMENT_RECEIPT: {
    heading: "PAYMENT RECEIPT",
    subheading: "Acknowledgement of Payment",
    columns: [
      { key: "particulars", label: "Payment Particulars", widthPct: 50, align: "left" },
      { key: "mode", label: "Method / Ref", widthPct: 25, align: "center" },
      { key: "amount", label: "Amount (₹)", widthPct: 25, align: "right" },
    ],
    terms: "Receipt valid subject to realization of cheque or electronic transfer.",
  },
  EXPENSE_RECEIPT: {
    heading: "EXPENSE VOUCHER",
    subheading: "Site & Operational Expense Record",
    columns: [
      { key: "description", label: "Expense Description", widthPct: 48, align: "left" },
      { key: "category", label: "Category", widthPct: 24, align: "center" },
      { key: "amount", label: "Amount (₹)", widthPct: 28, align: "right" },
    ],
    terms: "Verified against submitted bills and site expenditure authorization rules.",
  },
  INVOICE: {
    heading: "TAX INVOICE",
    subheading: "Billing Statement",
    columns: [
      { key: "item", label: "Particulars", widthPct: 48, align: "left" },
      { key: "qty", label: "Tax / Qty", widthPct: 22, align: "right" },
      { key: "amount", label: "Amount (₹)", widthPct: 30, align: "right" },
    ],
    terms: "Please remit payment by due date referencing the invoice number above.",
  },
};

export function sanitizeEditableText(input: unknown, maxLen = 4000): string {
  if (input === null || input === undefined) return "";
  const str = String(input)
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script>/gi, "")
    .replace(/<[^>]*>/g, "")
    .trim();
  return str.slice(0, maxLen);
}

export function sanitizeImageUrl(url: unknown): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://") || trimmed.startsWith("/")) {
    return trimmed.slice(0, 2000);
  }
  if (/^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.slice(0, 600_000);
  }
  return "";
}

export function sanitizeTemplateConfig(
  raw: Partial<UnifiedDocumentTemplateConfig> | null | undefined,
  fallback: UnifiedDocumentTemplateConfig
): UnifiedDocumentTemplateConfig {
  const src = raw && typeof raw === "object" ? raw : {};

  const safeColumns = Array.isArray(src.columns) && src.columns.length > 0
    ? src.columns.slice(0, 8).map((c, idx) => ({
        key: sanitizeEditableText(c?.key || `col_${idx}`, 40) || `col_${idx}`,
        label: sanitizeEditableText(c?.label || "Column", 60) || "Column",
        widthPct: Math.max(10, Math.min(70, Number(c?.widthPct) || 25)),
        align: (["left", "center", "right"].includes(String(c?.align)) ? c.align : "left") as "left" | "center" | "right",
      }))
    : fallback.columns;

  const safeExtraRows = Array.isArray(src.extraRows)
    ? src.extraRows.slice(0, 30).map((r, idx) => ({
        id: sanitizeEditableText(r?.id || `row_${idx}`, 60) || `row_${idx}`,
        cells: Array.isArray(r?.cells) ? r.cells.slice(0, 8).map((cell) => sanitizeEditableText(cell, 300)) : [],
        isCustom: true,
        locked: false,
      }))
    : fallback.extraRows;

  const safeBlocks = Array.isArray(src.customBlocks)
    ? src.customBlocks.slice(0, 15).map((b, idx) => ({
        id: sanitizeEditableText(b?.id || `blk_${idx}`, 60) || `blk_${idx}`,
        title: sanitizeEditableText(b?.title || "", 120),
        content: sanitizeEditableText(b?.content || "", 1000),
        align: (["left", "center", "right"].includes(String(b?.align)) ? b.align : "left") as "left" | "center" | "right",
      }))
    : fallback.customBlocks;

  const validSections = new Set<UnifiedSectionId>(DEFAULT_SECTION_ORDER);
  const incomingOrder = Array.isArray(src.sectionOrder)
    ? (src.sectionOrder.filter((s) => validSections.has(s as UnifiedSectionId)) as UnifiedSectionId[])
    : [];
  const mergedOrder = [...incomingOrder];
  DEFAULT_SECTION_ORDER.forEach((sec) => {
    if (!mergedOrder.includes(sec)) mergedOrder.push(sec);
  });

  return {
    companyName: sanitizeEditableText(src.companyName ?? fallback.companyName, 140) || fallback.companyName,
    tagline: sanitizeEditableText(src.tagline ?? fallback.tagline, 180),
    companyAddress: sanitizeEditableText(src.companyAddress ?? fallback.companyAddress, 400),
    contactPhone: sanitizeEditableText(src.contactPhone ?? fallback.contactPhone, 60),
    contactEmail: sanitizeEditableText(src.contactEmail ?? fallback.contactEmail, 120),
    gstin: sanitizeEditableText(src.gstin ?? fallback.gstin, 40),
    logoUrl: src.logoUrl !== undefined ? sanitizeImageUrl(src.logoUrl) : fallback.logoUrl,
    signatoryLabel: sanitizeEditableText(src.signatoryLabel ?? fallback.signatoryLabel, 80) || "Authorized Signatory",
    signatoryName: sanitizeEditableText(src.signatoryName ?? fallback.signatoryName, 100),
    signatoryImage: src.signatoryImage !== undefined ? sanitizeImageUrl(src.signatoryImage) : fallback.signatoryImage,
    accentColor: /^#[0-9A-Fa-f]{6}$/.test(String(src.accentColor || "")) ? String(src.accentColor) : fallback.accentColor,
    docHeading: sanitizeEditableText(src.docHeading ?? fallback.docHeading, 120) || fallback.docHeading,
    docSubheading: sanitizeEditableText(src.docSubheading ?? fallback.docSubheading, 180),
    headerAlign: src.headerAlign === "center" ? "center" : "left",
    fontSize: src.fontSize === "sm" || src.fontSize === "lg" ? src.fontSize : "md",
    columns: safeColumns,
    extraRows: safeExtraRows,
    customBlocks: safeBlocks,
    notesText: sanitizeEditableText(src.notesText ?? fallback.notesText, 2000),
    termsText: sanitizeEditableText(src.termsText ?? fallback.termsText, 3000),
    footerText: sanitizeEditableText(src.footerText ?? fallback.footerText, 400),
    sectionOrder: mergedOrder,
  };
}

export async function buildBaseTemplateForCompany(
  companyId: string,
  docType: UnifiedDocType
): Promise<UnifiedDocumentTemplateConfig> {
  const [company, legacyBranding, orgDefaultRow, typeRow] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { name: true } }),
    getCompanySettingJson<Record<string, any>>(companyId, "QUOTATION_BRANDING", {}),
    prisma.documentTemplate.findUnique({
      where: { uq_doc_template_company_type: { company_id: companyId, doc_type: "ORG_DEFAULT" } },
    }),
    docType !== "ORG_DEFAULT"
      ? prisma.documentTemplate.findUnique({
          where: { uq_doc_template_company_type: { company_id: companyId, doc_type: docType } },
        })
      : Promise.resolve(null),
  ]);

  const meta = HEADING_DEFAULTS[docType] || HEADING_DEFAULTS.ORG_DEFAULT;

  const baseDefault: UnifiedDocumentTemplateConfig = {
    companyName: legacyBranding.companyName || company?.name || "Organization",
    tagline: legacyBranding.tagline || "",
    companyAddress: legacyBranding.address || "",
    contactPhone: legacyBranding.phone || "",
    contactEmail: legacyBranding.email || "",
    gstin: legacyBranding.gstin || "",
    logoUrl: legacyBranding.logoUrl || "",
    signatoryLabel: legacyBranding.signatoryTitle || "Authorized Signatory",
    signatoryName: legacyBranding.signatoryName || "",
    signatoryImage: legacyBranding.signatureUrl || "",
    accentColor: legacyBranding.accentColor || "#0F172A",
    docHeading: meta.heading,
    docSubheading: meta.subheading,
    headerAlign: "left",
    fontSize: "md",
    columns: meta.columns,
    extraRows: [],
    customBlocks: [],
    notesText: "",
    termsText: meta.terms,
    footerText: `Generated for ${company?.name || "Organization"}`,
    sectionOrder: [...DEFAULT_SECTION_ORDER],
  };

  let merged = baseDefault;
  if (orgDefaultRow?.config && typeof orgDefaultRow.config === "object") {
    const orgCfg = orgDefaultRow.config as Partial<UnifiedDocumentTemplateConfig>;
    // Org default supplies company branding + signatory + footer without overriding doc-specific headings/columns
    merged = sanitizeTemplateConfig(
      {
        ...merged,
        companyName: orgCfg.companyName ?? merged.companyName,
        tagline: orgCfg.tagline ?? merged.tagline,
        companyAddress: orgCfg.companyAddress ?? merged.companyAddress,
        contactPhone: orgCfg.contactPhone ?? merged.contactPhone,
        contactEmail: orgCfg.contactEmail ?? merged.contactEmail,
        gstin: orgCfg.gstin ?? merged.gstin,
        logoUrl: orgCfg.logoUrl ?? merged.logoUrl,
        signatoryLabel: orgCfg.signatoryLabel ?? merged.signatoryLabel,
        signatoryName: orgCfg.signatoryName ?? merged.signatoryName,
        signatoryImage: orgCfg.signatoryImage ?? merged.signatoryImage,
        accentColor: orgCfg.accentColor ?? merged.accentColor,
        footerText: orgCfg.footerText ?? merged.footerText,
      },
      merged
    );
  }

  if (typeRow?.config && typeof typeRow.config === "object") {
    merged = sanitizeTemplateConfig(typeRow.config as Partial<UnifiedDocumentTemplateConfig>, merged);
  }

  return merged;
}

export async function saveCompanyDocumentTemplate(
  companyId: string,
  docType: UnifiedDocType,
  rawConfig: Partial<UnifiedDocumentTemplateConfig>,
  updatedBy: string
) {
  const base = await buildBaseTemplateForCompany(companyId, docType);
  const sanitized = sanitizeTemplateConfig(rawConfig, base);

  return prisma.documentTemplate.upsert({
    where: {
      uq_doc_template_company_type: {
        company_id: companyId,
        doc_type: docType,
      },
    },
    update: {
      config: sanitized as any,
      updated_by: updatedBy,
    },
    create: {
      company_id: companyId,
      doc_type: docType,
      name: `${docType} Default`,
      config: sanitized as any,
      is_default: true,
      updated_by: updatedBy,
    },
  });
}

export async function resetCompanyDocumentTemplate(companyId: string, docType: UnifiedDocType) {
  await prisma.documentTemplate
    .deleteMany({
      where: { company_id: companyId, doc_type: docType },
    })
    .catch(() => {});
  return buildBaseTemplateForCompany(companyId, docType);
}

/**
 * Fetches an immutable or per-document snapshot scoped strictly by companyId.
 */
export async function getDocumentSnapshot(companyId: string, docType: UnifiedDocType, entityId: string) {
  return prisma.documentSnapshot.findUnique({
    where: {
      uq_doc_snapshot_company_doc_entity: {
        company_id: companyId,
        doc_type: docType,
        entity_id: entityId,
      },
    },
  });
}

/**
 * Saves an organization-isolated document snapshot.
 * Verified financial totals in payload are preserved if already finalized, preventing silent accounting overrides.
 */
export async function saveDocumentSnapshot(params: {
  companyId: string;
  docType: UnifiedDocType;
  entityId: string;
  docNumber?: string | null;
  title?: string | null;
  payload: Record<string, any>;
  templateConfig: Partial<UnifiedDocumentTemplateConfig>;
  isFinalized?: boolean;
  actorId: string;
  saveAsTemplate?: boolean;
  saveOrgBranding?: boolean;
}) {
  const {
    companyId,
    docType,
    entityId,
    docNumber,
    title,
    payload,
    templateConfig,
    isFinalized,
    actorId,
    saveAsTemplate,
    saveOrgBranding,
  } = params;

  const base = await buildBaseTemplateForCompany(companyId, docType);
  const sanitizedConfig = sanitizeTemplateConfig(templateConfig, base);
  const existingSnapshot = await getDocumentSnapshot(companyId, docType, entityId);

  // If already finalized, preserve verified accounting/payroll payload and only update presentation
  const effectivePayload =
    existingSnapshot?.is_finalized && existingSnapshot.payload
      ? (existingSnapshot.payload as Record<string, any>)
      : payload;

  return prisma.$transaction(async (tx) => {
    const snapshot = await tx.documentSnapshot.upsert({
      where: {
        uq_doc_snapshot_company_doc_entity: {
          company_id: companyId,
          doc_type: docType,
          entity_id: entityId,
        },
      },
      update: {
        doc_number: docNumber ?? existingSnapshot?.doc_number ?? null,
        title: title ?? existingSnapshot?.title ?? null,
        payload: effectivePayload as any,
        template_config: sanitizedConfig as any,
        is_finalized: Boolean(existingSnapshot?.is_finalized || isFinalized),
        updated_by: actorId,
      },
      create: {
        company_id: companyId,
        doc_type: docType,
        entity_id: entityId,
        doc_number: docNumber || null,
        title: title || null,
        payload: effectivePayload as any,
        template_config: sanitizedConfig as any,
        is_finalized: Boolean(isFinalized),
        created_by: actorId,
        updated_by: actorId,
      },
    });

    if (saveAsTemplate) {
      await tx.documentTemplate.upsert({
        where: {
          uq_doc_template_company_type: {
            company_id: companyId,
            doc_type: docType,
          },
        },
        update: { config: sanitizedConfig as any, updated_by: actorId },
        create: {
          company_id: companyId,
          doc_type: docType,
          name: `${docType} Default`,
          config: sanitizedConfig as any,
          is_default: true,
          updated_by: actorId,
        },
      });
    }

    if (saveOrgBranding) {
      const orgBase = await buildBaseTemplateForCompany(companyId, "ORG_DEFAULT");
      const orgMerged = sanitizeTemplateConfig(
        {
          ...orgBase,
          companyName: sanitizedConfig.companyName,
          tagline: sanitizedConfig.tagline,
          companyAddress: sanitizedConfig.companyAddress,
          contactPhone: sanitizedConfig.contactPhone,
          contactEmail: sanitizedConfig.contactEmail,
          gstin: sanitizedConfig.gstin,
          logoUrl: sanitizedConfig.logoUrl,
          signatoryLabel: sanitizedConfig.signatoryLabel,
          signatoryName: sanitizedConfig.signatoryName,
          signatoryImage: sanitizedConfig.signatoryImage,
          accentColor: sanitizedConfig.accentColor,
          footerText: sanitizedConfig.footerText,
        },
        orgBase
      );

      await tx.documentTemplate.upsert({
        where: {
          uq_doc_template_company_type: {
            company_id: companyId,
            doc_type: "ORG_DEFAULT",
          },
        },
        update: { config: orgMerged as any, updated_by: actorId },
        create: {
          company_id: companyId,
          doc_type: "ORG_DEFAULT",
          name: "Organization Default Branding",
          config: orgMerged as any,
          is_default: true,
          updated_by: actorId,
        },
      });
    }

    return snapshot;
  });
}
