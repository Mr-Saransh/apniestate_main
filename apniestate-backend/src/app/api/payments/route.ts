import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { CreatePaymentSchema } from "@/modules/payments/payments.schema";
import { getPayments, createPayment } from "@/modules/payments/payments.service";
import { isOrgFinanceRole, resolveUserCompanyId } from "@/modules/finance/expense-auth";
import { ok, created, forbidden } from "@/lib/response";

export const GET = withAuth(async (req: NextRequest, user) => {
  if (!isOrgFinanceRole(user.role)) {
    return forbidden("Organization-wide payment records require Builder, Admin, or Accountant access.");
  }
  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return forbidden("Organization workspace required.");

  const url = new URL(req.url);
  const filters = {
    vendor_id: url.searchParams.get("vendor_id") || undefined,
    contractor_id: url.searchParams.get("contractor_id") || undefined,
    status: url.searchParams.get("status") || undefined,
    company_id: companyId,
  };
  const payments = await getPayments(filters);
  return ok(payments);
});

export const POST = withAuth(async (req: NextRequest, user) => {
  if (!isOrgFinanceRole(user.role)) {
    return forbidden("Only Builders, Admins, or Accountants can record payments.");
  }
  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return forbidden("Organization workspace required.");

  const parsed = await validateBody(req, CreatePaymentSchema);
  if ("error" in parsed) return parsed.error;
  const payment = await createPayment(parsed.data, companyId);
  return created(payment, "Payment recorded");
});
