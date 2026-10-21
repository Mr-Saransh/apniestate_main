import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, notFound, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import {
  getHrmEmployeeById,
  updateHrmEmployee,
  deleteHrmEmployee,
} from "@/modules/hrm/hrm.service";
import { UpdateHrmEmployeeSchema } from "@/modules/hrm/hrm.schema";

// GET /api/crm/hrm/employees/[id] — Get single employee with attendance, leaves, salaries history
export const GET = withCrmAuth(async (req: NextRequest, user, context) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const { id } = await context.params;
    const employee = await getHrmEmployeeById(auth.companyId, id);
    if (!employee) {
      return notFound("Employee not found in your company");
    }

    return ok(employee);
  } catch (err: any) {
    console.error("HRM Employee GET error:", err);
    return serverError(err.message || "Failed to fetch employee");
  }
});

// PATCH /api/crm/hrm/employees/[id] — Update employee details or activate/deactivate
export const PATCH = withCrmAuth(async (req: NextRequest, user, context) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const { id } = await context.params;
    const body = await req.json();
    const parsed = UpdateHrmEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => i.message).join(", ");
      return badRequest(issues);
    }

    const updated = await updateHrmEmployee(auth.companyId, id, parsed.data);
    if (!updated) {
      return notFound("Employee not found in your company");
    }

    return ok(updated, "Employee updated successfully");
  } catch (err: any) {
    console.error("HRM Employee PATCH error:", err);
    return serverError(err.message || "Failed to update employee");
  }
});

// DELETE /api/crm/hrm/employees/[id] — Delete employee
export const DELETE = withCrmAuth(async (req: NextRequest, user, context) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const { id } = await context.params;
    const deleted = await deleteHrmEmployee(auth.companyId, id);
    if (!deleted) {
      return notFound("Employee not found in your company");
    }

    return ok(null, "Employee deleted successfully");
  } catch (err: any) {
    console.error("HRM Employee DELETE error:", err);
    return serverError(err.message || "Failed to delete employee");
  }
});
