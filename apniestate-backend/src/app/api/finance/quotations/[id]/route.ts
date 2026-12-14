import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { ok, notFound, forbidden, serverError } from "@/lib/response";
import { assertProjectAccess, resolveUserCompanyId } from "@/modules/finance/expense-auth";
import {
  deleteCompanyQuotation,
  getCompanyQuotationById,
  updateCompanyQuotation,
} from "@/modules/finance/quotations.service";

const ALLOWED_QUOTATION_ROLES = new Set(["BUILDER", "ADMIN", "ACCOUNTANT", "PROJECT_MANAGER"]);

export const GET = withAuth(async (_req: NextRequest, user, { params }: { params: Promise<{ id: string }> }) => {
  try {
    if (!ALLOWED_QUOTATION_ROLES.has(user.role)) {
      return forbidden("You do not have permission to view quotations.");
    }
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const { id } = await params;
    const quote = await getCompanyQuotationById(companyId, id);
    if (!quote) return notFound("Quotation");

    if (quote.project_id) {
      const access = await assertProjectAccess(user, quote.project_id);
      if (!access.ok) {
        return Response.json({ success: false, message: access.error }, { status: access.status });
      }
    }

    return ok(quote);
  } catch (err: any) {
    console.error("Quotation GET [id] error:", err);
    return serverError(err?.message || "Failed to fetch quotation");
  }
});

export const PUT = withAuth(async (req: NextRequest, user, { params }: { params: Promise<{ id: string }> }) => {
  try {
    if (!ALLOWED_QUOTATION_ROLES.has(user.role)) {
      return forbidden("You do not have permission to update quotations.");
    }
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const { id } = await params;
    const existing = await getCompanyQuotationById(companyId, id);
    if (!existing) return notFound("Quotation");

    if (existing.project_id) {
      const access = await assertProjectAccess(user, existing.project_id);
      if (!access.ok) {
        return Response.json({ success: false, message: access.error }, { status: access.status });
      }
    }

    const body = await req.json();
    const updated = await updateCompanyQuotation(companyId, id, body);
    if (!updated) return notFound("Quotation");

    return ok(updated, "Quotation updated successfully");
  } catch (err: any) {
    console.error("Quotation PUT [id] error:", err);
    return serverError(err?.message || "Failed to update quotation");
  }
});

export const DELETE = withAuth(async (_req: NextRequest, user, { params }: { params: Promise<{ id: string }> }) => {
  try {
    if (!ALLOWED_QUOTATION_ROLES.has(user.role)) {
      return forbidden("You do not have permission to delete quotations.");
    }
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const { id } = await params;
    const existing = await getCompanyQuotationById(companyId, id);
    if (!existing) return notFound("Quotation");

    if (existing.project_id) {
      const access = await assertProjectAccess(user, existing.project_id);
      if (!access.ok) {
        return Response.json({ success: false, message: access.error }, { status: access.status });
      }
    }

    await deleteCompanyQuotation(companyId, id);
    return ok({ success: true }, "Quotation deleted successfully");
  } catch (err: any) {
    console.error("Quotation DELETE [id] error:", err);
    return serverError(err?.message || "Failed to delete quotation");
  }
});
