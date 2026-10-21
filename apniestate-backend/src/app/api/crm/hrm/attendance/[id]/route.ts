import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, notFound, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { updateHrmAttendance } from "@/modules/hrm/hrm.service";
import { UpdateAttendanceSchema } from "@/modules/hrm/hrm.schema";

// PATCH /api/crm/hrm/attendance/[id] — Edit attendance record
export const PATCH = withCrmAuth(async (req: NextRequest, user, context) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const { id } = await context.params;
    const body = await req.json();

    const parsed = UpdateAttendanceSchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => i.message).join(", ");
      return badRequest(issues);
    }

    const updated = await updateHrmAttendance(auth.companyId, id, parsed.data);
    if (!updated) {
      return notFound("Attendance record not found in your company");
    }

    return ok(updated, "Attendance updated successfully");
  } catch (err: any) {
    console.error("HRM Attendance PATCH error:", err);
    return serverError(err.message || "Failed to update attendance");
  }
});
