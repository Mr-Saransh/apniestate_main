import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, forbidden, serverError } from "@/lib/response";
import { prisma } from "@/lib/prisma";
import { resolveUserCompanyId } from "@/modules/finance/expense-auth";
import {
  buildBaseTemplateForCompany,
  getDocumentSnapshot,
  saveDocumentSnapshot,
  SUPPORTED_DOC_TYPES,
  type UnifiedDocType,
} from "@/modules/documents/unified-document.service";

function parseDocType(raw: string | null): UnifiedDocType | null {
  const val = (raw || "").toUpperCase() as UnifiedDocType;
  if (!val || val === "ORG_DEFAULT" || !SUPPORTED_DOC_TYPES.includes(val)) return null;
  return val;
}

export const GET = withAuth(async (req: NextRequest, user) => {
  try {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const url = new URL(req.url);
    const docType = parseDocType(url.searchParams.get("doc_type"));
    const entityId = url.searchParams.get("entity_id");
    const owner = ["BUILDER", "ADMIN"].includes(user.role);
    const salary = user.role === "HR" || user.crm_role === "CRM_MANAGER";
    if (!owner && docType && (docType === "SALARY_SLIP") !== salary) return forbidden();

    if (docType && entityId) {
      const [snapshot, defaultTemplate] = await Promise.all([
        getDocumentSnapshot(companyId, docType, entityId),
        buildBaseTemplateForCompany(companyId, docType),
      ]);
      return ok({ snapshot, defaultTemplate });
    }

    const list = await prisma.documentSnapshot.findMany({
      where: {
        company_id: companyId,
        ...(docType ? { doc_type: docType } : owner ? {} : { doc_type: salary ? "SALARY_SLIP" : { not: "SALARY_SLIP" } }),
      },
      orderBy: { updated_at: "desc" },
      take: 50,
    });

    return ok(list);
  } catch (err: any) {
    console.error("Document snapshots GET error:", err);
    return serverError(err.message || "Failed to fetch document snapshot");
  }
});

export const POST = withAuth(async (req: NextRequest, user) => {
  try {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const body = await req.json();
    const docType = parseDocType(body.doc_type);
    const entityId = String(body.entity_id || "").trim();

    if (!docType || !entityId) {
      return badRequest("Valid doc_type and entity_id are required.");
    }

    const canSaveTemplate =
      user.role === "BUILDER" ||
      user.role === "ADMIN" ||
      (user.role === "HR" && docType === "SALARY_SLIP") ||
      (user.role === "ACCOUNTANT" && ["INVOICE", "PAYMENT_RECEIPT", "EXPENSE_RECEIPT", "QUOTATION"].includes(docType));

    const snapshot = await saveDocumentSnapshot({
      companyId,
      docType,
      entityId,
      docNumber: body.doc_number,
      title: body.title,
      payload: body.payload || {},
      templateConfig: body.template_config || {},
      isFinalized: Boolean(body.is_finalized),
      actorId: user.sub,
      saveAsTemplate: Boolean(body.save_as_template && canSaveTemplate),
      saveOrgBranding: Boolean(body.save_org_branding && canSaveTemplate),
    });

    return ok(snapshot, "Document saved successfully");
  } catch (err: any) {
    console.error("Document snapshots POST error:", err);
    return serverError(err.message || "Failed to save document snapshot");
  }
});

export const PUT = POST;
