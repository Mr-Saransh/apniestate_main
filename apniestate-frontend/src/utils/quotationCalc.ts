export interface QuotationLineInput {
  quantity: number;
  rate: number;
}

export interface QuotationTotalsResult {
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  grandTotal: number;
}

/**
 * Shared quotation calculation logic aligned with backend /api/finance/quotations.
 */
export function computeQuotationTotals(
  items: QuotationLineInput[],
  discountType: 'PERCENT' | 'FIXED',
  discountValue: number,
  taxRate: number
): QuotationTotalsResult {
  const subtotal = items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.rate) || 0),
    0
  );
  const rawDiscount =
    discountType === 'PERCENT'
      ? subtotal * ((Number(discountValue) || 0) / 100)
      : Number(discountValue) || 0;
  const discountAmount = Math.max(0, Math.min(subtotal, rawDiscount));
  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const taxAmount = (taxableAmount * (Number(taxRate) || 0)) / 100;
  const grandTotal = taxableAmount + taxAmount;

  return {
    subtotal,
    discountAmount,
    taxableAmount,
    taxAmount,
    grandTotal,
  };
}
