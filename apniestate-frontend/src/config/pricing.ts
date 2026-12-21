export type PlanTier = 'BASIC' | 'PROFESSIONAL' | 'ENTERPRISE';
export type DurationOption = 1 | 4 | 6 | 12;

export type CurrencyCode =
  | 'INR'
  | 'USD'
  | 'AED'
  | 'EUR'
  | 'GBP'
  | 'SAR'
  | 'QAR'
  | 'SGD'
  | 'AUD'
  | 'CAD';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  label: string;
  locale: string;
  /** Approximate multiplier to convert INR amount -> display currency amount */
  rateFromINR: number;
}

export const SUPPORTED_CURRENCIES: CurrencyConfig[] = [
  { code: 'INR', symbol: '₹', label: 'INR (₹) — India', locale: 'en-IN', rateFromINR: 1 },
  { code: 'USD', symbol: '$', label: 'USD ($) — United States', locale: 'en-US', rateFromINR: 1 / 85 },
  { code: 'AED', symbol: 'AED', label: 'AED — UAE Dirham', locale: 'en-US', rateFromINR: 1 / 23.15 },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Europe', locale: 'en-IE', rateFromINR: 1 / 92 },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — United Kingdom', locale: 'en-GB', rateFromINR: 1 / 108 },
  { code: 'SAR', symbol: 'SAR', label: 'SAR — Saudi Riyal', locale: 'en-US', rateFromINR: 1 / 22.65 },
  { code: 'QAR', symbol: 'QAR', label: 'QAR — Qatari Riyal', locale: 'en-US', rateFromINR: 1 / 23.35 },
  { code: 'SGD', symbol: 'S$', label: 'SGD (S$) — Singapore', locale: 'en-SG', rateFromINR: 1 / 63 },
  { code: 'AUD', symbol: 'A$', label: 'AUD (A$) — Australia', locale: 'en-AU', rateFromINR: 1 / 55 },
  { code: 'CAD', symbol: 'C$', label: 'CAD (C$) — Canada', locale: 'en-CA', rateFromINR: 1 / 61 },
];

export function formatCurrencyFromINR(amountInINR: number, currencyCode: CurrencyCode = 'INR'): string {
  const cfg = SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode) || SUPPORTED_CURRENCIES[0];
  const converted = Math.round(amountInINR * cfg.rateFromINR);
  try {
    return new Intl.NumberFormat(cfg.locale, {
      style: 'currency',
      currency: cfg.code,
      currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: 0,
    }).format(converted);
  } catch {
    return `${cfg.symbol} ${converted.toLocaleString('en-US')}`;
  }
}

export const ONE_TIME_SETUP_COST_INR = 31500;

export const DURATION_PACKAGES: Record<
  DurationOption,
  { months: DurationOption; discountRate: number; label: string; shortLabel: string; badge?: string }
> = {
  1: { months: 1, discountRate: 0, label: '1 Month', shortLabel: '1 Mo', badge: 'No Discount' },
  4: { months: 4, discountRate: 0.1, label: '4 Months', shortLabel: '4 Mo', badge: '10% OFF' },
  6: { months: 6, discountRate: 0.15, label: '6 Months', shortLabel: '6 Mo', badge: '15% OFF' },
  12: { months: 12, discountRate: 0.35, label: '12 Months', shortLabel: '12 Mo', badge: '35% OFF • Best Value' },
};

export interface PlanFeatureItem {
  text: string;
  included: boolean;
  highlight?: boolean;
}

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  setupCost: number;
  monthlyPrice: number;
  maxProjects: string;
  hasCrm: boolean;
  isRecommended: boolean;
  description: string;
  features: PlanFeatureItem[];
}

export const COMMERCIAL_PLAN_DEFINITIONS: PlanDefinition[] = [
  {
    id: 'BASIC',
    name: 'Basic',
    setupCost: ONE_TIME_SETUP_COST_INR,
    monthlyPrice: 7000,
    maxProjects: '1 Active Project',
    hasCrm: false,
    isRecommended: false,
    description: 'Essential construction management for single-site builders & individual developers.',
    features: [
      { text: '1 Active Project limit', included: true, highlight: true },
      { text: 'Daily Progress Reports (DPR), Photos & Combined PDF', included: true },
      { text: 'Entry-Based Materials, Vendors & Low Stock Alerts', included: true },
      { text: 'Expenses, Cashbook & SOR Quotations', included: true },
      { text: 'Labour Attendance & Equipment Logs', included: true },
      { text: 'Sub-Contractors, Project Intelligence & Geo-Map', included: false },
      { text: 'Real Estate CRM, HRM Payroll & Weekly Reports', included: false },
    ],
  },
  {
    id: 'PROFESSIONAL',
    name: 'Professional',
    setupCost: ONE_TIME_SETUP_COST_INR,
    monthlyPrice: 14000,
    maxProjects: '3 Active Projects',
    hasCrm: false,
    isRecommended: false,
    description: 'Designed for expanding contractors overseeing up to 3 active construction sites.',
    features: [
      { text: 'Up to 3 Active Projects with instant switching', included: true, highlight: true },
      { text: 'Everything in Basic ERP Suite', included: true },
      { text: 'Project Budgets, Vendor Dues & Invoices', included: true },
      { text: 'Sub-Contractor Portal & Work Allocation', included: true },
      { text: 'Project Health & Money Leakage Intelligence', included: true },
      { text: 'Geo-Tagged Workforce & Branded E-Sign Documents', included: true },
      { text: 'Real Estate CRM, HRM Payroll & Weekly Reports', included: false },
    ],
  },
  {
    id: 'ENTERPRISE',
    name: 'Enterprise',
    setupCost: ONE_TIME_SETUP_COST_INR,
    monthlyPrice: 18000,
    maxProjects: 'Unlimited Projects',
    hasCrm: true,
    isRecommended: true,
    description: 'Complete Construction ERP + CRM + HRM suite for established real estate companies.',
    features: [
      { text: 'Unlimited Active Projects (∞)', included: true, highlight: true },
      { text: 'Everything in Professional ERP Suite', included: true },
      { text: 'Complete Real Estate CRM (Leads, Folders & Pipeline)', included: true, highlight: true },
      { text: 'Telecaller Permissions, Follow-ups & Deals Hub', included: true },
      { text: 'Centralized HRM & Payroll with Auto-Emailed Slips', included: true },
      { text: 'Automated Monday 9 AM Executive Email Reports', included: true },
      { text: 'Priority Onboarding & 24/7 Dedicated Support', included: true },
    ],
  },
];

export function calculatePlanPricing(plan: PlanDefinition, duration: DurationOption) {
  const pkg = DURATION_PACKAGES[duration];
  const effectiveMonthly = Math.round(plan.monthlyPrice * (1 - pkg.discountRate));
  const grossSubscription = plan.monthlyPrice * duration;
  const discountAmount = Math.round(grossSubscription * pkg.discountRate);
  const subscriptionAmount = grossSubscription - discountAmount;
  const setupCost = plan.setupCost;
  const totalInitial = setupCost + subscriptionAmount;

  return {
    effectiveMonthly,
    grossSubscription,
    discountRate: pkg.discountRate,
    discountPercent: Math.round(pkg.discountRate * 100),
    discountAmount,
    subscriptionAmount,
    setupCost,
    totalInitial,
  };
}
