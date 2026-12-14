import { apiClient } from './client';

export type UnifiedDocType =
  | 'ORG_DEFAULT'
  | 'QUOTATION'
  | 'SALARY_SLIP'
  | 'PAYMENT_RECEIPT'
  | 'EXPENSE_RECEIPT'
  | 'INVOICE';

export type UnifiedSectionId =
  | 'header'
  | 'meta'
  | 'table'
  | 'totals'
  | 'custom_blocks'
  | 'notes_terms'
  | 'signatory_footer';

export interface UnifiedDocumentColumn {
  key: string;
  label: string;
  widthPct: number;
  align?: 'left' | 'center' | 'right';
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
  align?: 'left' | 'center' | 'right';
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
  headerAlign: 'left' | 'center';
  fontSize: 'sm' | 'md' | 'lg';
  columns: UnifiedDocumentColumn[];
  extraRows: UnifiedDocumentRow[];
  customBlocks: UnifiedDocumentBlock[];
  notesText: string;
  termsText: string;
  footerText: string;
  sectionOrder: UnifiedSectionId[];
}

export interface UnifiedDocumentMetaField {
  label: string;
  value: string;
}

export interface UnifiedDocumentTotalLine {
  label: string;
  value: string;
  emphasis?: boolean;
}

export interface UnifiedDocumentPayload {
  docNumber: string;
  issueDate: string;
  statusBadge?: string;
  partyTitle?: string;
  partyName?: string;
  partyDetails?: string[];
  metaFields: UnifiedDocumentMetaField[];
  verifiedRows: string[][];
  totals: UnifiedDocumentTotalLine[];
  currencySymbol?: string;
}

export interface DocumentSnapshotRecord {
  id: string;
  company_id: string;
  doc_type: UnifiedDocType;
  entity_id: string;
  doc_number?: string | null;
  title?: string | null;
  payload: UnifiedDocumentPayload;
  template_config: UnifiedDocumentTemplateConfig;
  is_finalized: boolean;
  created_at: string;
  updated_at: string;
}

export const documentsUnifiedApi = {
  getTemplate: (docType: UnifiedDocType) =>
    apiClient.get<{
      orgDefault: UnifiedDocumentTemplateConfig;
      resolved: UnifiedDocumentTemplateConfig;
      docType: UnifiedDocType;
    }>(`/documents/templates?doc_type=${docType}`, { noCache: true }),

  saveTemplate: (docType: UnifiedDocType, config: Partial<UnifiedDocumentTemplateConfig>) =>
    apiClient.put<any>('/documents/templates', { doc_type: docType, config }),

  resetTemplate: (docType: UnifiedDocType) =>
    apiClient.delete<{ resolved: UnifiedDocumentTemplateConfig; docType: UnifiedDocType }>(
      `/documents/templates?doc_type=${docType}`
    ),

  getSnapshot: (docType: UnifiedDocType, entityId: string) =>
    apiClient.get<{
      snapshot: DocumentSnapshotRecord | null;
      defaultTemplate: UnifiedDocumentTemplateConfig;
    }>(`/documents/snapshots?doc_type=${docType}&entity_id=${encodeURIComponent(entityId)}`, {
      noCache: true,
    }),

  listSnapshots: (docType?: UnifiedDocType) =>
    apiClient.get<DocumentSnapshotRecord[]>(
      `/documents/snapshots${docType ? `?doc_type=${docType}` : ''}`,
      { noCache: true }
    ),

  saveSnapshot: (params: {
    doc_type: UnifiedDocType;
    entity_id: string;
    doc_number?: string;
    title?: string;
    payload: UnifiedDocumentPayload;
    template_config: Partial<UnifiedDocumentTemplateConfig>;
    is_finalized?: boolean;
    save_as_template?: boolean;
    save_org_branding?: boolean;
  }) => apiClient.post<DocumentSnapshotRecord>('/documents/snapshots', params),
};
