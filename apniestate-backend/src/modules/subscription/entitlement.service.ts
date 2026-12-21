import { prisma } from "@/lib/prisma";
import { SubscriptionStatus, type Subscription } from "@prisma/client";
import { TtlMemoryCache } from "@/lib/memory-cache";

const entitlementsCache = new TtlMemoryCache<any>(2000);

export function invalidateEntitlementsCache(companyId?: string | null) {
  if (companyId) {
    entitlementsCache.delete(companyId);
  } else {
    entitlementsCache.clear();
  }
}

export type CommercialPlanId = "BASIC" | "PROFESSIONAL" | "ENTERPRISE";

export interface PlanConfig {
  id: CommercialPlanId;
  name: string;
  badge: string;
  setupCost: number; // One-time setup fee (1,00,000 | 1,50,000 | 2,00,000)
  monthlyPrice: number; // Monthly recurring fee (10,000 | 20,000 | 40,000)
  basePrice: number; // Maintained for backward-compat (same as monthlyPrice)
  maxActiveProjects: number; // 1, 3, or Infinity
  hasCRM: boolean;
  hasConstruction: boolean;
  allowedDurations: number[]; // [1, 4, 6, 12]
  description: string;
  features: string[];
}

export const DURATION_DISCOUNTS: Record<number, { discountRate: number; label: string }> = {
  1: { discountRate: 0, label: "No Discount" },
  4: { discountRate: 0.10, label: "10% Discount" },
  6: { discountRate: 0.15, label: "15% Discount" },
  12: { discountRate: 0.35, label: "35% Discount" },
};

const PLAN_BASIC: PlanConfig = {
  id: "BASIC",
  name: "Basic",
  badge: "Basic",
  setupCost: 31500,
  monthlyPrice: 7000,
  basePrice: 7000,
  maxActiveProjects: 1,
  hasCRM: false,
  hasConstruction: true,
  allowedDurations: [1, 4, 6, 12],
  description: "Essential construction management for single-site builders & individual developers.",
  features: [
    "1 Active Project Workspace",
    "Daily Progress Reports (DPR), Photos & Combined PDF",
    "Entry-Based Materials, Vendors & Low Stock Alerts",
    "Finance Expenses, Cashbook & SOR Quotations",
    "Labour Attendance, Equipment & Site Logs",
  ],
};

const PLAN_PROFESSIONAL: PlanConfig = {
  id: "PROFESSIONAL",
  name: "Professional",
  badge: "Professional",
  setupCost: 31500,
  monthlyPrice: 14000,
  basePrice: 14000,
  maxActiveProjects: 3,
  hasCRM: false,
  hasConstruction: true,
  allowedDurations: [1, 4, 6, 12],
  description: "Designed for expanding contractors overseeing up to 3 active construction sites.",
  features: [
    "Up to 3 Active Projects with Instant Switching",
    "Everything in Basic + Project Budgets & Vendor Dues",
    "Sub-Contractor Portal & Work Allocation",
    "Project Health & Money Leakage Intelligence",
    "Geo-Tagged Workforce & Site Map Verification",
    "Custom Document Branding & E-Sign Templates",
  ],
};

const PLAN_ENTERPRISE: PlanConfig = {
  id: "ENTERPRISE",
  name: "Enterprise",
  badge: "Enterprise",
  setupCost: 31500,
  monthlyPrice: 18000,
  basePrice: 18000,
  maxActiveProjects: Infinity,
  hasCRM: true,
  hasConstruction: true,
  allowedDurations: [1, 4, 6, 12],
  description: "Complete Construction ERP + CRM + HRM suite for established real estate companies.",
  features: [
    "Unlimited Active Projects",
    "Everything in Professional",
    "Complete Real Estate CRM (Leads, Folders, Telecallers & Pipeline)",
    "Centralized HRM & Payroll (Slips & Auto-Email)",
    "Automated Weekly Builder Executive Email Reports",
    "Priority Onboarding & 24/7 Dedicated Support",
  ],
};

export const COMMERCIAL_PLANS: Record<string, PlanConfig> = {
  BASIC: PLAN_BASIC,
  PROFESSIONAL: PLAN_PROFESSIONAL,
  ENTERPRISE: PLAN_ENTERPRISE,
  // Seamless backward-compatibility for existing DB subscriptions
  PLAN_30K: PLAN_BASIC,
  PLAN_50K: PLAN_PROFESSIONAL,
  PLAN_100K: PLAN_ENTERPRISE,
};

export function resolvePlanKey(rawPlanId?: string | null): CommercialPlanId {
  if (!rawPlanId) return "BASIC";
  if (rawPlanId === "ENTERPRISE" || rawPlanId === "PLAN_100K") return "ENTERPRISE";
  if (rawPlanId === "PROFESSIONAL" || rawPlanId === "PLAN_50K") return "PROFESSIONAL";
  return "BASIC";
}

export interface SubscriptionPriceBreakdown {
  planId: CommercialPlanId;
  durationMonths: number;
  monthlyPrice: number;
  grossSubscriptionPrice: number;
  discountPercentage: number;
  discountAmount: number;
  subscriptionPrice: number;
  setupCost: number;
  totalPrice: number;
  isRenewal: boolean;
}

/**
 * Calculates complete transparent breakdown of subscription price.
 * Formula:
 *  - grossSubscription = monthlyPrice × durationMonths
 *  - discount = grossSubscription × discountRate
 *  - subscriptionAmount = grossSubscription - discount
 *  - setupCost = isRenewal ? 0 : one-time setup fee (Setup cost remains unchanged; discount applies only to subscription)
 *  - total = setupCost + subscriptionAmount
 */
export function calculateSubscriptionBreakdown(
  planId: string,
  durationMonths: number,
  options?: { isRenewal?: boolean }
): SubscriptionPriceBreakdown {
  const normalizedId = resolvePlanKey(planId);
  const plan = COMMERCIAL_PLANS[normalizedId];
  if (!plan) {
    throw new Error(`Invalid plan: ${planId}. Allowed: BASIC, PROFESSIONAL, ENTERPRISE`);
  }
  if (!plan.allowedDurations.includes(durationMonths)) {
    throw new Error(`Invalid duration: ${durationMonths} months. Allowed: ${plan.allowedDurations.join(", ")}`);
  }

  const isRenewal = !!options?.isRenewal;
  const monthlyPrice = plan.monthlyPrice;
  const grossSubscriptionPrice = monthlyPrice * durationMonths;
  const discountInfo = DURATION_DISCOUNTS[durationMonths] || { discountRate: 0 };
  const discountRate = discountInfo.discountRate;
  const discountPercentage = Math.round(discountRate * 100);
  const discountAmount = Math.round(grossSubscriptionPrice * discountRate);
  const subscriptionPrice = grossSubscriptionPrice - discountAmount;
  
  // Setup cost is a one-time cost. Subsequent renewals pay only the monthly plan.
  const setupCost = isRenewal ? 0 : plan.setupCost;
  const totalPrice = setupCost + subscriptionPrice;

  return {
    planId: normalizedId,
    durationMonths,
    monthlyPrice,
    grossSubscriptionPrice,
    discountPercentage,
    discountAmount,
    subscriptionPrice,
    setupCost,
    totalPrice,
    isRenewal,
  };
}

/**
 * Calculates total subscription price (INR) considering setup cost and duration discounts.
 */
export function calculateSubscriptionPrice(
  planId: string,
  durationMonths: number,
  options?: { isRenewal?: boolean }
): number {
  return calculateSubscriptionBreakdown(planId, durationMonths, options).totalPrice;
}

/**
 * Retrieves the latest active or demo subscription for a company.
 * Prioritizes ACTIVE and TRIAL_ACTIVE subscriptions over EXPIRED ones.
 */
export async function getCompanySubscription(companyId: string) {
  if (!companyId) return null;

  const sub = await prisma.subscription.findFirst({
    where: { company_id: companyId },
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
  });
  return sub ? effectivePlan(sub) : null;
}

export function effectivePlan(sub:Subscription){
  const now = Date.now();
  const end = Math.min(sub.end_date.getTime(), sub.expires_at?.getTime() ?? Infinity);
  const valid = ["ACTIVE","TRIAL_ACTIVE","EXPIRING_SOON"].includes(sub.status);
  const expired = ["CANCELLED","EXPIRED","TRIAL_EXPIRED"].includes(sub.status)
    || (valid && !sub.is_demo && end <= now);
  const status = expired ? (sub.type === "TRIAL" || sub.status === "TRIAL_ACTIVE" || sub.status === "TRIAL_EXPIRED"
    ? SubscriptionStatus.TRIAL_EXPIRED : SubscriptionStatus.EXPIRED) : sub.status;
  return { ...sub, status, end_date: new Date(end), is_expired: expired,
    is_active: valid && !expired && (sub.is_demo || sub.start_date.getTime() <= now) };
}

/**
 * Returns comprehensive entitlement summary for a company context.
 * For any TRIAL users, delivers the best package: ENTERPRISE (unlimited projects + CRM).
 */
export async function getCompanyEntitlements(companyId: string | null | undefined, fallbackUserId?: string) {
  let effectiveCompanyId = companyId;

  if (!effectiveCompanyId) {
    return {
      company_id: null,
      plan_id: null,
      plan_name: "No Workspace",
      badge: "None",
      base_price: 0,
      status: SubscriptionStatus.NONE,
      is_demo: false,
      is_active: false,
      is_expired: false,
      starts_at: null,
      expires_at: null,
      days_remaining: 0,
      max_projects: 0,
      active_projects_count: 0,
      can_create_project: false,
      can_create_project_reason: "No workspace selected",
      has_crm: false,
      has_construction: false,
    };
  }


  const [sub, activeProjectsCount] = await Promise.all([
      getCompanySubscription(effectiveCompanyId!),
      prisma.project.count({
        where: {
          company_id: effectiveCompanyId!,
          status: { in: ["PLANNING", "ACTIVE", "ON_HOLD"] },
        },
      }),
    ]);

  const isDemo = !!sub?.is_demo;
  const isTrial = sub?.type === "TRIAL" || sub?.status === SubscriptionStatus.TRIAL_ACTIVE;

  // ALL TRIAL USERS RECEIVE THE BEST PACKAGE: ENTERPRISE (Unlimited projects + full CRM)
  const rawPlanId = isTrial ? "ENTERPRISE" : (sub?.plan || "BASIC");
  const planKey = resolvePlanKey(rawPlanId);
  const plan = COMMERCIAL_PLANS[planKey];

  const isActive = !!sub?.is_active;
  const isExpired = !!sub && sub.is_expired;

  let daysRemaining = 0;
  const endDate = sub?.end_date || sub?.expires_at;
  if (isDemo) {
    daysRemaining = 9999;
  } else if (endDate) {
    daysRemaining = Math.max(0, Math.ceil((new Date(endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
  }

  const maxProjects = plan.maxActiveProjects === Infinity ? -1 : plan.maxActiveProjects;
  let canCreateProject = false;
  let canCreateProjectReason = "";

  if (!sub) {
    canCreateProject = false;
    canCreateProjectReason = "No active subscription. Please select a plan or start a 15-day free trial.";
  } else if (sub.status === SubscriptionStatus.PENDING_TRIAL) {
    canCreateProject = false;
    canCreateProjectReason = "Your 15-day free trial request is pending admin approval. You will receive full access once approved.";
  } else if (isExpired) {
    canCreateProject = false;
    canCreateProjectReason = isTrial
      ? "Your 15-day free trial has expired. Upgrade your subscription to continue creating projects."
      : "Your subscription has expired. Please renew your plan to create projects.";
  } else if (!isActive) {
    canCreateProject = false;
    canCreateProjectReason = "Your subscription or trial is pending approval or inactive.";
  } else if (plan.maxActiveProjects !== Infinity && activeProjectsCount >= plan.maxActiveProjects) {
    canCreateProject = false;
    canCreateProjectReason = `Your current ${plan.name} allows ${plan.maxActiveProjects} active project${plan.maxActiveProjects === 1 ? "" : "s"}. Archive an existing project or upgrade your plan.`;
  } else {
    canCreateProject = true;
  }

  return {
    company_id: effectiveCompanyId,
    plan_id: plan.id,
    plan_name: isTrial ? "Enterprise (Trial)" : plan.name,
    badge: isTrial ? "Trial" : plan.badge,
    setup_cost: plan.setupCost,
    monthly_price: plan.monthlyPrice,
    base_price: plan.basePrice,
    status: sub?.status || SubscriptionStatus.NONE,
    is_demo: isDemo,
    is_active: isActive,
    is_expired: isExpired,
    starts_at: sub?.start_date || sub?.starts_at || null,
    expires_at: endDate || null,
    days_remaining: daysRemaining,
    max_projects: maxProjects, // -1 means unlimited
    active_projects_count: activeProjectsCount,
    can_create_project: canCreateProject,
    can_create_project_reason: canCreateProjectReason,
    has_crm: isActive && plan.hasCRM,
    has_construction: isActive && plan.hasConstruction,
    server_time: new Date(),
  };
}

/**
 * Checks whether a company is allowed to create a new active project.
 * Supports fallback userId for self-healing workspace context.
 */
export async function canCreateProject(companyId: string | null | undefined, userId?: string): Promise<{
  allowed: boolean;
  reason?: string;
  currentActiveCount: number;
  maxProjects: number | "unlimited";
}> {
  const entitlements = await getCompanyEntitlements(companyId, userId);

  return {
    allowed: entitlements.can_create_project,
    reason: entitlements.can_create_project ? undefined : entitlements.can_create_project_reason,
    currentActiveCount: entitlements.active_projects_count,
    maxProjects: entitlements.max_projects === -1 ? "unlimited" : entitlements.max_projects,
  };
}

/**
 * Checks whether a company is allowed to access CRM features.
 * CRM is included in the Enterprise Plan and free trial.
 */
export async function canAccessCRM(companyId: string | null | undefined, userId?: string): Promise<{
  allowed: boolean;
  reason?: string;
}> {
  const entitlements = await getCompanyEntitlements(companyId, userId);

  if (!entitlements.is_active) {
    return {
      allowed: false,
      reason: entitlements.is_expired
        ? "Your trial or subscription has expired. Please upgrade or renew to access CRM."
        : "Your subscription is not active. Please subscribe to access CRM.",
    };
  }

  if (!entitlements.has_crm) {
    return {
      allowed: false,
      reason: "CRM is available exclusively on the Enterprise Plan. Upgrade your plan to manage leads, pipelines, and deals.",
    };
  }

  return { allowed: true };
}

/**
 * Returns project usage metrics for a company.
 */
export async function getProjectUsage(companyId: string | null | undefined, userId?: string) {
  if (!companyId && !userId) return { activeCount: 0, limit: 0, canCreate: false };
  const entitlements = await getCompanyEntitlements(companyId, userId);
  return {
    activeCount: entitlements.active_projects_count,
    limit: entitlements.max_projects === -1 ? "Unlimited" : entitlements.max_projects,
    canCreate: entitlements.can_create_project,
    plan: entitlements.plan_name,
  };
}

