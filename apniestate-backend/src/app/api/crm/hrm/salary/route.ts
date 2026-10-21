import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { getHrmSalaries, createHrmSalary } from "@/modules/hrm/hrm.service";
import { CreateSalarySchema } from "@/modules/hrm/hrm.schema";

// GET /api/crm/hrm/salary — List salaries by month, employee, and payment status
export const GET = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const url = new URL(req.url);
    const payroll_month = url.searchParams.get("month") || undefined;
    const employee_id = url.searchParams.get("employee_id") || undefined;
    const payment_status = url.searchParams.get("payment_status") || undefined;

    const salaries = await getHrmSalaries(auth.companyId, {
      payroll_month,
      employee_id,
      payment_status,
    });

    return ok(salaries);
  } catch (err: any) {
    console.error("HRM Salary GET error:", err);
    return serverError(err.message || "Failed to fetch salaries");
  }
});

// POST /api/crm/hrm/salary — Record a monthly salary entry with backend validation
export const POST = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const body = await req.json();
    const parsed = CreateSalarySchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => i.message).join(", ");
      return badRequest(issues);
    }

    const record = await createHrmSalary(auth.companyId, parsed.data);
    return ok(record, "Salary record created successfully");
  } catch (err: any) {
    console.error("HRM Salary POST error:", err);
    return badRequest(err.message || "Failed to create salary record");
  }
});
