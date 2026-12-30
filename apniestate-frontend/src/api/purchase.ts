import { apiClient as api } from './client';

export interface BOQItemSummary {
  id: string;
  name: string;
  unit: string;
  planned: number;
  used: number;
  consumed?: number;
  ordered?: number;
  received?: number;
  acceptedReceived?: number;
  rejected?: number;
  remaining?: number;
  remainingToProcure?: number;
  remainingToConsume?: number;
  rate?: number;
  actualPurchaseRate?: number;
  rateVariance?: number;
  rateVariancePercent?: number;
  amount?: number;
  category?: string;
  code?: string | null;
  remarks?: string | null;
}

export interface BOQCategorySummary {
  id: string;
  name: string;
  items: BOQItemSummary[];
}

export interface MaterialRequestSummary {
  id: string;
  name: string;
  stage: string;
  qty: string;
  quantity?: number;
  requestedQuantity?: number;
  approvedQuantity?: number;
  orderedQuantity?: number;
  isLocked?: boolean;
  unit?: string;
  date: string;
  createdAt?: string;
  priority?: string;
  notes?: string | null;
}

export interface OrderItemSummary {
  id: string;
  materialId: string;
  materialName: string;
  unit: string;
  orderedQty: number;
  receivedQty: number;
  pendingQty: number;
  unitPrice?: number;
  quotedPrice?: number;
  priceVariance?: number;
}

export interface OrderSummary {
  id: string;
  poNumber?: string;
  name: string;
  vendor: string;
  amount: string;
  numericAmount?: number;
  status: string;
  date: string;
  createdAt?: string;
  deliveryDate?: string | null;
  eta: string;
  items?: OrderItemSummary[];
  quotationId?: string | null;
  totalQuotedAmount?: number;
  totalNegotiatedSavings?: number;
  notes?: string;
}

export interface VendorSummary {
  id: string;
  name: string;
  category: string;
  phone?: string | null;
  gst: string;
  orders: number;
  totalPurchased?: number;
  paidAmount?: number;
  dueAmount?: number;
  due: string;
}

export interface ReceivedSummary {
  id: string;
  poId?: string;
  poNumber?: string;
  entryType?: string;
  challanNumber?: string;
  name: string;
  vendor: string;
  vendorId?: string;
  vendorPhone?: string | null;
  amount: string | null;
  totalAmount?: number | null;
  paidAmount?: number | null;
  remainingDue?: number | null;
  paymentMode?: 'PAID' | 'PARTIAL' | 'CREDIT' | string;
  paymentMethod?: 'UPI' | 'BANK_TRANSFER' | 'CASH' | 'CHEQUE' | string;
  paymentStatus?: 'PAID' | 'PARTIAL' | 'UNPAID' | 'CANCELLED' | 'RECORDED' | 'LOGGED' | string;
  dueId?: string | null;
  received: string;
  deliveryDateRaw?: string;
  receivedAt?: string;
  receivedTime?: string;
  deliverySpeed?: 'ON_TIME' | 'SLOW' | 'DELAYED' | string;
  remarks?: string | null;
  quality: string;
  billUrl?: string | null;
  fullItems?: {
    materialId?: string;
    name: string;
    qty: number;
    acceptedQty?: number;
    unit: string;
    price: number | null;
    total: number | null;
  }[];
}

export interface QuotationSummary {
  id: string;
  vendorId?: string;
  vendor: string;
  vendorPhone?: string;
  material: string;
  rate: string;
  numericRate?: number;
  quantity?: number;
  unit?: string;
  total: string;
  numericTotal?: number;
  deliveryTime?: string;
  status: string;
  date?: string;
  items?: {
    materialId?: string;
    materialName: string;
    quantity: number;
    rate: number;
    unit?: string;
  }[];
}

export interface InventorySummary {
  id: string;
  material: string;
  stock: string;
  availableQuantity?: number;
  unit?: string;
  reorderLevel: string;
}

export interface ConsumptionLog {
  id: string;
  material: string;
  qty: string;
  date: string;
  dateRaw?: string;
  time: string;
}

export interface MaterialsBudgetSummary {
  allocated: number;
  spent: number;
  remaining: number;
  utilization: number;
  configured: boolean;
}

export interface MaterialsStatsSummary {
  totalPurchased: number;
  totalPaid: number;
  totalDue: number;
  entriesCount: number;
}

export interface MaterialCatalogEntry {
  id: string;
  name: string;
  unit: string;
  category: string;
  lastRate: number;
  lastVendorId: string | null;
}

export interface PurchaseSummaryResponse {
  boq_items: BOQItemSummary[];
  boq_categories?: BOQCategorySummary[];
  material_requests: MaterialRequestSummary[];
  orders: OrderSummary[];
  vendors: VendorSummary[];
  received: ReceivedSummary[];
  quotations: QuotationSummary[];
  inventory: InventorySummary[];
  consumption_logs: ConsumptionLog[];
  materials_budget?: MaterialsBudgetSummary;
  materials_stats?: MaterialsStatsSummary;
  materials_catalog?: MaterialCatalogEntry[];
}

export const purchaseApi = {
  getSummary: (projectId: string) => api.get<PurchaseSummaryResponse>(`/purchase/summary?project_id=${projectId}`),
  performAction: (action: string, payload: any) => api.post<{ success: boolean }>(`/purchase/actions`, { action, payload }),
};
