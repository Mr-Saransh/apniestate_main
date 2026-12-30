import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { CreateVendorSchema, UpdateVendorSchema } from "./vendors.schema";

import { isOrgFinanceRole } from "@/modules/finance/expense-auth";

export async function getVendors(userId: string, companyId?: string | null, role?: string | null) {
  if (!companyId) return [];
  const includeFinancials = !role || isOrgFinanceRole(role);
  const vendors = await prisma.vendor.findMany({
    where: { company_id: companyId },
    include: {
      ratings: {
        select: { id: true, score: true, comment: true, created_at: true, user: { select: { name: true } } },
        orderBy: { created_at: "desc" },
      },
      finance_dues: includeFinancials ? {
        where: { due_type: "VENDOR_PURCHASE" },
        select: { total_amount: true, paid_amount: true, remaining_amount: true, status: true },
      } : false,
      _count: { select: { invoices: true, payments: true, ratings: true, purchase_orders: true } },
    },
    orderBy: { name: "asc" },
  });

  return vendors.map((v: any) => {
    const ratingCount = v.ratings?.length || 0;
    const avgRating = ratingCount > 0
      ? Number((v.ratings.reduce((sum: number, r: any) => sum + r.score, 0) / ratingCount).toFixed(1))
      : 0;
    const totalPurchased = includeFinancials
      ? (v.finance_dues || []).reduce((sum: number, d: any) => sum + (Number(d.total_amount) || 0), 0)
      : null;
    const dueAmount = includeFinancials
      ? (v.finance_dues || []).reduce((sum: number, d: any) => sum + (Number(d.remaining_amount) || 0), 0)
      : null;
    const totalPaid = includeFinancials
      ? (v.finance_dues || []).reduce((sum: number, d: any) => sum + (Number(d.paid_amount) || 0), 0)
      : null;
    return {
      ...v,
      finance_dues: undefined,
      ratingCount,
      avgRating,
      totalPurchased,
      totalPaid,
      dueAmount,
      orderCount: v._count?.purchase_orders || 0,
    };
  });
}

export async function getVendorById(id: string, companyId?: string | null) {
  if (!companyId) return null;
  return prisma.vendor.findFirst({
    where: { id, company_id: companyId },
    include: {
      payments: { orderBy: { date: "desc" }, take: 10 },
      invoices: { orderBy: { created_at: "desc" }, take: 10 },
      ratings: { include: { user: { select: { name: true } } }, orderBy: { created_at: "desc" } },
      _count: { select: { invoices: true, payments: true, ratings: true } },
    },
  });
}

export async function createVendor(data: any, userId: string, companyId?: string | null) {
  return prisma.vendor.create({
    data: {
      ...data,
      company_id: companyId || null
    }
  });
}

export async function updateVendor(id: string, data: any, companyId?: string | null) {
  if (!companyId) return null;
  const existing = await prisma.vendor.findFirst({ where: { id, company_id: companyId } });
  if (!existing) return null;
  return prisma.vendor.update({ where: { id }, data });
}

export async function deleteVendor(id: string, companyId?: string | null) {
  if (!companyId) return null;
  const existing = await prisma.vendor.findFirst({ where: { id, company_id: companyId } });
  if (!existing) return null;
  return prisma.vendor.update({
    where: { id },
    data: { is_active: false },
  });
}

// ─── Vendor Ratings ──────────────────────────────────────

export async function getVendorRatings(vendorId: string, companyId?: string | null) {
  if (!companyId) return [];
  const vendor = await prisma.vendor.findFirst({ where: { id: vendorId, company_id: companyId } });
  if (!vendor) return [];

  return prisma.vendorRating.findMany({
    where: { vendor_id: vendorId },
    include: { user: { select: { name: true } } },
    orderBy: { created_at: "desc" }
  });
}

export async function addVendorRating(vendorId: string, userId: string, score: number, comment?: string, companyId?: string | null) {
  if (!companyId) return null;
  const vendor = await prisma.vendor.findFirst({ where: { id: vendorId, company_id: companyId } });
  if (!vendor) return null;

  return prisma.vendorRating.create({
    data: { vendor_id: vendorId, user_id: userId, score, comment },
    include: { user: { select: { name: true } } }
  });
}
