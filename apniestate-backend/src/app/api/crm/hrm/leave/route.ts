import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { getHrmLeaves, createHrmLeave } from "@/modules/hrm/hrm.service";
import { CreateLeaveSchema } from "@/modules/hrm/hrm.schema";

// GET /api/crm/hrm/leave — List leaves with filters (employee_id, month, leave_type, status)
export const GET = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const url = new URL(req.url);
    const employee_id = url.searchParams.get("employee_id") || undefined;
    const month = url.searchParams.get("month") || undefined; // YYYY-MM
    const leave_type = url.searchParams.get("leave_type") || undefined;
    const status = url.searchParams.get("status") || undefined;

    const leaves = await getHrmLeaves(auth.companyId, {
      employee_id,
      month,
      leave_type,
      status,
    });

    return ok(leaves);
  } catch (err: any) {
    console.error("HRM Leaves GET error:", err);
    return serverError(err.message || "Failed to fetch leaves");
  }
});

// POST /api/crm/hrm/leave — Submit / Record a leave request
export const POST = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const body = await req.json();
    const parsed = CreateLeaveSchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => i.message).join(", ");
      return badRequest(issues);
    }

    const leave = await createHrmLeave(auth.companyId, parsed.data);
    return ok(leave, "Leave request submitted successfully");
  } catch (err: any) {
    console.error("HRM Leaves POST error:", err);
    return badRequest(err.message || "Failed to submit leave request");
  }
});
