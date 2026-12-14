import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, forbidden, serverError } from "@/lib/response";
import { resolveUserCompanyId } from "@/modules/finance/expense-auth";
import {
  buildBaseTemplateForCompany,
  resetCompanyDocumentTemplate,
  saveCompanyDocumentTemplate,
  SUPPORTED_DOC_TYPES,
  type UnifiedDocType,
} from "@/modules/documents/unified-document.service";

function parseDocType(raw: string | null): UnifiedDocType | null {
  const val = (raw || "ORG_DEFAULT").toUpperCase() as UnifiedDocType;
  return SUPPORTED_DOC_TYPES.includes(val) ? val : null;
}

function canEditCompanyTemplates(role: string, docType: UnifiedDocType): boolean {
  if (role === "BUILDER" || role === "ADMIN") return true;
  if (role === "HR" && docType === "SALARY_SLIP") return true;
  if (role === "ACCOUNTANT" && ["INVOICE", "PAYMENT_RECEIPT", "EXPENSE_RECEIPT", "QUOTATION"].includes(docType)) return true;
  return false;
}

export const GET = withAuth(async (req: NextRequest, user) => {
  try {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const url = new URL(req.url);
    const docType = parseDocType(url.searchParams.get("doc_type"));
    if (!docType) return badRequest("Unsupported doc_type.");

    const [orgDefault, resolved] = await Promise.all([
      buildBaseTemplateForCompany(companyId, "ORG_DEFAULT"),
      buildBaseTemplateForCompany(companyId, docType),
    ]);

    return ok({ orgDefault, resolved, docType });
  } catch (err: any) {
    console.error("Document templates GET error:", err);
    return serverError(err.message || "Failed to load document templates");
  }
});

export const PUT = withAuth(async (req: NextRequest, user) => {
  try {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const body = await req.json();
    const docType = parseDocType(body.doc_type);
    if (!docType) return badRequest("Unsupported doc_type.");

    if (!canEditCompanyTemplates(user.role, docType)) {
      return forbidden("You do not have permission to modify organization document templates.");
    }

    const saved = await saveCompanyDocumentTemplate(companyId, docType, body.config || {}, user.sub);
    return ok(saved, "Document template saved");
  } catch (err: any) {
    console.error("Document templates PUT error:", err);
    return serverError(err.message || "Failed to save document template");
  }
});

export const DELETE = withAuth(async (req: NextRequest, user) => {
  try {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const url = new URL(req.url);
    const docType = parseDocType(url.searchParams.get("doc_type"));
    if (!docType) return badRequest("Unsupported doc_type.");

    if (!canEditCompanyTemplates(user.role, docType)) {
      return forbidden("You do not have permission to reset organization document templates.");
    }

    const resetConfig = await resetCompanyDocumentTemplate(companyId, docType);
    return ok({ resolved: resetConfig, docType }, "Document template reset to default");
  } catch (err: any) {
    console.error("Document templates DELETE error:", err);
    return serverError(err.message || "Failed to reset document template");
  }
});
