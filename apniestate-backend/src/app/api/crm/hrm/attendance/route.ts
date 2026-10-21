import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import {
  getHrmAttendances,
  markHrmAttendance,
} from "@/modules/hrm/hrm.service";
import { MarkAttendanceSchema } from "@/modules/hrm/hrm.schema";

// GET /api/crm/hrm/attendance — List attendances with monthly filter and totals
export const GET = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const url = new URL(req.url);
    const date = url.searchParams.get("date") || undefined; // YYYY-MM-DD
    const month = url.searchParams.get("month") || undefined; // YYYY-MM
    const employee_id = url.searchParams.get("employee_id") || undefined;

    const result = await getHrmAttendances(auth.companyId, { date, month, employee_id });
    return ok(result);
  } catch (err: any) {
    console.error("HRM Attendance GET error:", err);
    return serverError(err.message || "Failed to fetch attendance");
  }
});

// POST /api/crm/hrm/attendance — Mark attendance for employee on date
export const POST = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const body = await req.json();

    // Default date to today if not provided
    if (!body.date) {
      body.date = new Date().toISOString().split("T")[0];
    }

    const parsed = MarkAttendanceSchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => i.message).join(", ");
      return badRequest(issues);
    }

    const record = await markHrmAttendance(auth.companyId, parsed.data);
    return ok(record, "Attendance marked successfully");
  } catch (err: any) {
    console.error("HRM Attendance POST error:", err);
    return badRequest(err.message || "Failed to mark attendance");
  }
});
