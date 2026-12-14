import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { UpdatePaymentSchema } from "@/modules/payments/payments.schema";
import { getPaymentById, updatePayment, deletePayment } from "@/modules/payments/payments.service";
import { isOrgFinanceRole, resolveUserCompanyId } from "@/modules/finance/expense-auth";
import { ok, notFound, noContent, forbidden } from "@/lib/response";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth(async (_req: NextRequest, user, ctx?: Ctx) => {
  if (!isOrgFinanceRole(user.role)) {
    return forbidden("Organization-wide payment records require Builder, Admin, or Accountant access.");
  }
  const companyId = await resolveUserCompanyId(user);
  const { id } = await ctx!.params;
  const payment = await getPaymentById(id);
  if (!payment) return notFound("Payment");
  if (payment.company_id && companyId && payment.company_id !== companyId) {
    return forbidden("Cross-organization payment access denied.");
  }
  return ok(payment);
});

export const PATCH = withAuth(async (req: NextRequest, user, ctx?: Ctx) => {
  if (!isOrgFinanceRole(user.role)) {
    return forbidden("Only Builders, Admins, or Accountants can update payments.");
  }
  const companyId = await resolveUserCompanyId(user);
  const { id } = await ctx!.params;
  const existing = await getPaymentById(id);
  if (!existing) return notFound("Payment");
  if (existing.company_id && companyId && existing.company_id !== companyId) {
    return forbidden("Cross-organization payment modification denied.");
  }

  const parsed = await validateBody(req, UpdatePaymentSchema);
  if ("error" in parsed) return parsed.error;
  const payment = await updatePayment(id, parsed.data);
  return ok(payment, "Payment updated");
});

export const DELETE = withAuth(async (_req: NextRequest, user, ctx?: Ctx) => {
  if (!isOrgFinanceRole(user.role)) {
    return forbidden("Only Builders, Admins, or Accountants can delete payments.");
  }
  const companyId = await resolveUserCompanyId(user);
  const { id } = await ctx!.params;
  const existing = await getPaymentById(id);
  if (!existing) return notFound("Payment");
  if (existing.company_id && companyId && existing.company_id !== companyId) {
    return forbidden("Cross-organization payment deletion denied.");
  }

  await deletePayment(id);
  return noContent();
});
