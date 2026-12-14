import type { UnifiedDocumentPayload } from '@/api/documents';
import type { Expense } from '@/api/expenses';
import type { Invoice } from '@/api/invoices';
import type { Payment } from '@/api/payments';
import type { HrmEmployee, HrmSalary } from '@/api/hrm';
import type { ClientQuotation } from '@/components/finance/QuotationsSection';

const fmtMoney = (n: number, sym = '₹') => `${sym}${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function mapSalaryToDocumentPayload(
  salary: HrmSalary,
  employee?: Partial<HrmEmployee> | null,
  currencySymbol = '₹'
): UnifiedDocumentPayload {
  const emp = employee || salary.employee;
  const allowances = Number(salary.allowances || 0);
  const deduction = Number(salary.deduction || 0);
  const advance = Number(salary.advance || 0);
  const baseSalary = Number(salary.monthly_salary || 0);
  const netPay = Math.max(0, baseSalary + allowances - deduction - advance);

  return {
    docNumber: salary.slip_number || `PAY-${salary.payroll_month}-${salary.id.slice(-5).toUpperCase()}`,
    issueDate: salary.paid_at
      ? new Date(salary.paid_at).toLocaleDateString('en-IN')
      : new Date().toLocaleDateString('en-IN'),
    statusBadge: salary.payment_status,
    partyTitle: 'Employee Details',
    partyName: emp?.name || 'Employee',
    partyDetails: [
      emp?.designation ? `Designation: ${emp.designation}` : '',
      emp?.email ? `Email: ${emp.email}` : '',
      emp?.phone ? `Phone: ${emp.phone}` : '',
    ].filter(Boolean),
    metaFields: [
      { label: 'Salary Period', value: salary.payroll_month },
      { label: 'Payment Status', value: salary.payment_status },
      ...(salary.payment_method ? [{ label: 'Payment Method', value: salary.payment_method.replace(/_/g, ' ') }] : []),
      ...(salary.transaction_reference ? [{ label: 'Reference #', value: salary.transaction_reference }] : []),
    ],
    verifiedRows: [
      ['Base Salary', 'Earning', fmtMoney(baseSalary, currencySymbol)],
      ...(allowances > 0 ? [['Allowances / Bonus', 'Earning', fmtMoney(allowances, currencySymbol)]] : []),
      ...(deduction > 0 ? [['Deductions', 'Deduction', `- ${fmtMoney(deduction, currencySymbol)}`]] : []),
      ...(advance > 0 ? [['Advance Recovery', 'Recovery', `- ${fmtMoney(advance, currencySymbol)}`]] : []),
    ],
    totals: [
      { label: 'Gross Earnings', value: fmtMoney(baseSalary + allowances, currencySymbol) },
      { label: 'Total Deductions', value: fmtMoney(deduction + advance, currencySymbol) },
      { label: 'Net Payable Salary', value: fmtMoney(netPay, currencySymbol), emphasis: true },
    ],
    currencySymbol,
  };
}

export function mapQuotationToDocumentPayload(q: ClientQuotation): UnifiedDocumentPayload {
  return {
    docNumber: q.quotation_number,
    issueDate: new Date(q.date).toLocaleDateString('en-IN'),
    statusBadge: q.status,
    partyTitle: 'Prepared For Client',
    partyName: q.client_name,
    partyDetails: [q.client_address || '', q.client_phone || '', q.client_email || ''].filter(Boolean),
    metaFields: [
      { label: 'Quotation #', value: q.quotation_number },
      ...(q.subject ? [{ label: 'Subject', value: q.subject }] : []),
      ...(q.valid_until ? [{ label: 'Valid Until', value: new Date(q.valid_until).toLocaleDateString('en-IN') }] : []),
      { label: 'Status', value: q.status },
    ],
    verifiedRows: (q.items || []).map((item) => [
      item.sor_code ? `[${item.sor_code}] ${item.description}` : item.description,
      `${item.quantity} ${item.unit}`,
      fmtMoney(item.rate),
      fmtMoney(item.amount),
    ]),
    totals: [
      { label: 'Subtotal', value: fmtMoney(q.subtotal) },
      ...(q.discount_amount > 0 ? [{ label: 'Discount', value: `- ${fmtMoney(q.discount_amount)}` }] : []),
      { label: `Tax (${q.tax_rate}%)`, value: fmtMoney(q.tax_amount) },
      { label: 'Grand Total', value: fmtMoney(q.grand_total), emphasis: true },
    ],
    currencySymbol: '₹',
  };
}

export function mapExpenseToDocumentPayload(expense: Expense, fallbackProjectName?: string): UnifiedDocumentPayload {
  return {
    docNumber: `EXP-${expense.id.slice(-6).toUpperCase()}`,
    issueDate: new Date(expense.date).toLocaleDateString('en-IN'),
    statusBadge: expense.status,
    partyTitle: 'Recorded By / Project',
    partyName: expense.user?.name || 'Site Staff',
    partyDetails: [
      expense.project?.name || fallbackProjectName ? `Project: ${expense.project?.name || fallbackProjectName}` : '',
      expense.site?.name ? `Site: ${expense.site.name}` : '',
    ].filter(Boolean),
    metaFields: [
      { label: 'Voucher #', value: `EXP-${expense.id.slice(-6).toUpperCase()}` },
      { label: 'Category', value: expense.category },
      { label: 'Approval Status', value: expense.status },
    ],
    verifiedRows: [[expense.description || 'General Project Expense', expense.category, fmtMoney(expense.amount)]],
    totals: [{ label: 'Total Expense Amount', value: fmtMoney(expense.amount), emphasis: true }],
    currencySymbol: '₹',
  };
}

export function mapPaymentToDocumentPayload(payment: Payment): UnifiedDocumentPayload {
  const payee = payment.vendor?.name || payment.contractor?.name || 'Payee';
  return {
    docNumber: `PMT-${payment.id.slice(-6).toUpperCase()}`,
    issueDate: new Date(payment.date).toLocaleDateString('en-IN'),
    statusBadge: payment.status,
    partyTitle: payment.vendor ? 'Paid To Vendor' : payment.contractor ? 'Paid To Contractor' : 'Paid To',
    partyName: payee,
    partyDetails: [
      payment.invoice?.number ? `Against Invoice: ${payment.invoice.number}` : '',
      payment.reference ? `Ref: ${payment.reference}` : '',
    ].filter(Boolean),
    metaFields: [
      { label: 'Receipt #', value: `PMT-${payment.id.slice(-6).toUpperCase()}` },
      { label: 'Method', value: payment.method.replace(/_/g, ' ') },
      { label: 'Status', value: payment.status },
    ],
    verifiedRows: [
      [
        payment.notes || `Payment to ${payee}${payment.invoice?.number ? ` (Inv #${payment.invoice.number})` : ''}`,
        `${payment.method.replace(/_/g, ' ')}${payment.reference ? ` · ${payment.reference}` : ''}`,
        fmtMoney(payment.amount),
      ],
    ],
    totals: [{ label: 'Total Paid', value: fmtMoney(payment.amount), emphasis: true }],
    currencySymbol: '₹',
  };
}

export function mapInvoiceToDocumentPayload(invoice: Invoice): UnifiedDocumentPayload {
  return {
    docNumber: invoice.number,
    issueDate: new Date(invoice.created_at).toLocaleDateString('en-IN'),
    statusBadge: invoice.status,
    partyTitle: 'Billed Party / Vendor',
    partyName: invoice.vendor?.name || 'Vendor',
    partyDetails: [
      invoice.project?.name ? `Project: ${invoice.project.name}` : '',
      invoice.site?.name ? `Site: ${invoice.site.name}` : '',
    ].filter(Boolean),
    metaFields: [
      { label: 'Invoice #', value: invoice.number },
      ...(invoice.due_date ? [{ label: 'Due Date', value: new Date(invoice.due_date).toLocaleDateString('en-IN') }] : []),
      { label: 'Status', value: invoice.status },
    ],
    verifiedRows: [
      [
        invoice.notes || `Invoice #${invoice.number}`,
        `Tax: ${fmtMoney(Number(invoice.tax_amount || 0))}`,
        fmtMoney(Number(invoice.amount || 0)),
      ],
    ],
    totals: [
      { label: 'Base Amount', value: fmtMoney(Number(invoice.amount || 0)) },
      { label: 'Tax Amount', value: fmtMoney(Number(invoice.tax_amount || 0)) },
      { label: 'Invoice Total', value: fmtMoney(Number(invoice.total || invoice.amount || 0)), emphasis: true },
    ],
    currencySymbol: '₹',
  };
}
