import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, notFound, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { updateHrmLeaveStatus } from "@/modules/hrm/hrm.service";
import { UpdateLeaveStatusSchema } from "@/modules/hrm/hrm.schema";

// PATCH /api/crm/hrm/leave/[id] — Approve or Reject a leave request
export const PATCH = withCrmAuth(async (req: NextRequest, user, context) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const { id } = await context.params;
    const body = await req.json();

    const parsed = UpdateLeaveStatusSchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => i.message).join(", ");
      return badRequest(issues);
    }

    const updated = await updateHrmLeaveStatus(
      auth.companyId,
      id,
      parsed.data.status,
      user.sub
    );

    if (!updated) {
      return notFound("Leave record not found in your company");
    }

    return ok(updated, `Leave status updated to ${parsed.data.status}`);
  } catch (err: any) {
    console.error("HRM Leave status PATCH error:", err);
    return serverError(err.message || "Failed to update leave status");
  }
});
