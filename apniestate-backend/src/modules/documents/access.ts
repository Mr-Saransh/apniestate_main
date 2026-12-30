import { prisma } from "@/lib/prisma";
import type { JWTPayload } from "@/types";

export async function allowedParent(type: string, id: string, user: JWTPayload) {
  if (typeof id !== "string" || !id || typeof type !== "string") return false;
  const normalizedType = type.trim().toUpperCase();
  if (normalizedType === "COMPANY") return id === "company-vault" || id === user.company_id;
  if (normalizedType === "MILESTONE") {
    const m = await prisma.milestone.findFirst({
      where: { id, project: { company_id: user.company_id || undefined } },
      select: { id: true },
    });
    return Boolean(m);
  }
  const parents = {
    PROJECT: prisma.project,
    SITE: prisma.site,
    DPR: prisma.dailyReport,
    INVOICE: prisma.invoice,
    GRN: prisma.goodsReceiptNote,
    EXPENSE: prisma.expense,
    PO: prisma.purchaseOrder,
    PURCHASE_ORDER: prisma.purchaseOrder,
    TASK: prisma.task,
    MATERIAL_REQUEST: prisma.materialRequest,
    WORKER: prisma.worker,
    QUOTATION: prisma.quotation,
    VENDOR: prisma.vendor,
    PAYMENT: prisma.payment,
    DOCUMENT: prisma.document,
    EQUIPMENT: prisma.equipment,
    CONTRACTOR: prisma.contractor,
    EMPLOYEE_REPORT: prisma.employeeReport,
    LABOUR_EVIDENCE: prisma.labourEvidence,
  };
  if (!Object.prototype.hasOwnProperty.call(parents, normalizedType)) return false;
  const table = parents[normalizedType as keyof typeof parents];
  return Boolean(await (table as any).findFirst({ where: { id }, select: { id: true } }));
}

export const canEditFile = (user: JWTPayload, file: { uploaded_by: string }) =>
  user.role === "ADMIN" || user.role === "BUILDER" || user.sub === file.uploaded_by;
