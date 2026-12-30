import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { UpdateDprSchema } from "@/modules/dpr/dpr.schema";
import { getDprById, updateDpr, deleteDpr } from "@/modules/dpr/dpr.service";
import { forbidden, ok, notFound } from "@/lib/response";
import { isWorkspaceAdminRole } from "@/middleware/policy";

export const GET = withAuth(async (req: NextRequest, user, { params }: { params: { id: string } }) => {
  const { id } = await params;
  const report = await getDprById(id, user.company_id || undefined);
  if (!report) return notFound("Daily Progress Report not found");
  return ok(report);
});

export const PATCH = withAuth(async (req: NextRequest, user, { params }: { params: { id: string } }) => {
  const { id } = await params;
  
  const parsed = await validateBody(req, UpdateDprSchema);
  if ("error" in parsed) return parsed.error;
  if (user.role === "SITE_SUPERVISOR" && ["APPROVED", "REJECTED"].includes(parsed.data.status || "")) return forbidden();

  if (!isWorkspaceAdminRole(user.role)) {
    const existing = await getDprById(id, user.company_id || undefined);
    if (existing?.status === "APPROVED") {
      return forbidden("Approved DPRs can only be edited by Admin / Builder.");
    }
  }

  try {
    const updated = await updateDpr(id, parsed.data, user.company_id || undefined, user.sub);
    return ok(updated);
  } catch (error: any) {
    return new Response(JSON.stringify({ success: false, error: { message: error.message } }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }
});

export const DELETE = withAuth(async (req: NextRequest, user, { params }: { params: { id: string } }) => {
  const { id } = await params;
  if (!isWorkspaceAdminRole(user.role)) {
    return forbidden("Only Admin / Builder can delete DPR records.");
  }
  
  try {
    await deleteDpr(id, user.company_id || undefined);
    return ok({ success: true, message: "DPR deleted successfully" });
  } catch (error: any) {
    return new Response(JSON.stringify({ success: false, error: { message: error.message } }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }
});
