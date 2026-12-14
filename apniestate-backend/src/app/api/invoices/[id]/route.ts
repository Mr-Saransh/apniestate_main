import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { UpdateInvoiceSchema } from "@/modules/invoices/invoices.schema";
import { getInvoiceById, updateInvoice, deleteInvoice } from "@/modules/invoices/invoices.service";
import { assertProjectAccess, isOrgFinanceRole, resolveUserCompanyId } from "@/modules/finance/expense-auth";
import { ok, notFound, noContent, forbidden } from "@/lib/response";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth(async (_req: NextRequest, user, ctx?: Ctx) => {
  const companyId = await resolveUserCompanyId(user);
  const { id } = await ctx!.params;
  const invoice = await getInvoiceById(id);
  if (!invoice) return notFound("Invoice");

  if (invoice.company_id && companyId && invoice.company_id !== companyId) {
    return forbidden("Cross-organization invoice access denied.");
  }
  if (invoice.project_id) {
    const access = await assertProjectAccess(user, invoice.project_id);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
  } else if (!isOrgFinanceRole(user.role)) {
    return forbidden("Organization-wide invoice access denied.");
  }

  return ok(invoice);
});

export const PATCH = withAuth(async (req: NextRequest, user, ctx?: Ctx) => {
  if (!isOrgFinanceRole(user.role)) {
    return forbidden("Only Builders, Admins, or Accountants can modify invoices.");
  }
  const companyId = await resolveUserCompanyId(user);
  const { id } = await ctx!.params;
  const existing = await getInvoiceById(id);
  if (!existing) return notFound("Invoice");
  if (existing.company_id && companyId && existing.company_id !== companyId) {
    return forbidden("Cross-organization invoice modification denied.");
  }

  const parsed = await validateBody(req, UpdateInvoiceSchema);
  if ("error" in parsed) return parsed.error;
  const invoice = await updateInvoice(id, parsed.data);
  return ok(invoice, "Invoice updated");
});

export const DELETE = withAuth(async (_req: NextRequest, user, ctx?: Ctx) => {
  if (!isOrgFinanceRole(user.role)) {
    return forbidden("Only Builders, Admins, or Accountants can delete invoices.");
  }
  const companyId = await resolveUserCompanyId(user);
  const { id } = await ctx!.params;
  const existing = await getInvoiceById(id);
  if (!existing) return notFound("Invoice");
  if (existing.company_id && companyId && existing.company_id !== companyId) {
    return forbidden("Cross-organization invoice deletion denied.");
  }

  await deleteInvoice(id);
  return noContent();
});
