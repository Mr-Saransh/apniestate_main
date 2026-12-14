import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, created, badRequest, forbidden, serverError } from "@/lib/response";
import { assertProjectAccess, resolveUserCompanyId } from "@/modules/finance/expense-auth";
import { createCompanyQuotation, listCompanyQuotations } from "@/modules/finance/quotations.service";

const ALLOWED_QUOTATION_ROLES = new Set(["BUILDER", "ADMIN", "ACCOUNTANT", "PROJECT_MANAGER"]);

export const GET = withAuth(async (req: NextRequest, user) => {
  try {
    if (!ALLOWED_QUOTATION_ROLES.has(user.role)) {
      return forbidden("You do not have permission to view project quotations.");
    }

    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const url = new URL(req.url);
    const projectId = url.searchParams.get("project_id");
    const status = url.searchParams.get("status");

    if (projectId) {
      const access = await assertProjectAccess(user, projectId);
      if (!access.ok) {
        return Response.json({ success: false, message: access.error }, { status: access.status });
      }
    }

    const list = await listCompanyQuotations(companyId, { projectId, status });
    return ok(list);
  } catch (err: any) {
    console.error("Quotations GET error:", err);
    return serverError(err?.message || "Failed to load quotations");
  }
});

export const POST = withAuth(async (req: NextRequest, user) => {
  try {
    if (!ALLOWED_QUOTATION_ROLES.has(user.role)) {
      return forbidden("You do not have permission to create quotations.");
    }

    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const body = await req.json();

    if (!body?.client_name || !body?.items || !Array.isArray(body.items) || body.items.length === 0) {
      return badRequest("client_name and at least one item are required");
    }

    if (body.project_id) {
      const access = await assertProjectAccess(user, body.project_id);
      if (!access.ok) {
        return Response.json({ success: false, message: access.error }, { status: access.status });
      }
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.sub },
      select: { name: true },
    });

    const newQuote = await createCompanyQuotation({
      companyId,
      userId: user.sub,
      userName: dbUser?.name || "User",
      body,
    });

    return created(newQuote, "Quotation created successfully");
  } catch (err: any) {
    console.error("Quotations POST error:", err);
    return serverError(err?.message || "Failed to create quotation");
  }
});
