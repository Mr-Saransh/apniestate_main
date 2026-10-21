import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, serverError, notFound } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import {
  getHrmEmployees,
  createHrmEmployee,
} from "@/modules/hrm/hrm.service";
import { CreateHrmEmployeeSchema } from "@/modules/hrm/hrm.schema";

// GET /api/crm/hrm/employees — List all company employees with search & filter
export const GET = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const url = new URL(req.url);
    const search = url.searchParams.get("search") || undefined;
    const status = url.searchParams.get("status") || undefined;

    const employees = await getHrmEmployees(auth.companyId, { search, status });
    return ok(employees);
  } catch (err: any) {
    console.error("HRM Employees GET error:", err);
    return serverError(err.message || "Failed to fetch employees");
  }
});

// POST /api/crm/hrm/employees — Add a new employee
export const POST = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const body = await req.json();
    const parsed = CreateHrmEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => i.message).join(", ");
      return badRequest(issues);
    }

    const newEmployee = await createHrmEmployee(auth.companyId, parsed.data);
    return ok(newEmployee, "Employee created successfully");
  } catch (err: any) {
    console.error("HRM Employees POST error:", err);
    return serverError(err.message || "Failed to create employee");
  }
});
