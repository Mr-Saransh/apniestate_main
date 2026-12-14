import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { CreateInvoiceSchema } from "@/modules/invoices/invoices.schema";
import { getInvoices, createInvoice } from "@/modules/invoices/invoices.service";
import { assertProjectAccess, isOrgFinanceRole, resolveUserCompanyId } from "@/modules/finance/expense-auth";
import { ok, created, forbidden } from "@/lib/response";

export const GET = withAuth(async (req: NextRequest, user) => {
  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return forbidden("Organization workspace required.");

  const url = new URL(req.url);
  const projectId = url.searchParams.get("project_id") || undefined;

  if (projectId) {
    const access = await assertProjectAccess(user, projectId);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
  } else if (!isOrgFinanceRole(user.role)) {
    return forbidden("Organization-wide invoices require Builder, Admin, or Accountant access.");
  }

  const filters = {
    project_id: projectId,
    vendor_id: url.searchParams.get("vendor_id") || undefined,
    status: url.searchParams.get("status") || undefined,
    company_id: companyId,
  };
  const invoices = await getInvoices(filters);
  return ok(invoices);
});

export const POST = withAuth(async (req: NextRequest, user) => {
  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return forbidden("Organization workspace required.");

  const parsed = await validateBody(req, CreateInvoiceSchema);
  if ("error" in parsed) return parsed.error;

  if (parsed.data.project_id) {
    const access = await assertProjectAccess(user, parsed.data.project_id);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
  } else if (!isOrgFinanceRole(user.role)) {
    return forbidden("Project ID is required.");
  }

  const invoice = await createInvoice(parsed.data, companyId);
  return created(invoice, "Invoice created");
});
