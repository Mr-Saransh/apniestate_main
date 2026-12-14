import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, notFound, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { updateHrmSalary } from "@/modules/hrm/hrm.service";
import { UpdateSalarySchema } from "@/modules/hrm/hrm.schema";

// PATCH /api/crm/hrm/salary/[id] — Update salary record (e.g. mark Paid/Pending or adjust deductions/advances)
export const PATCH = withCrmAuth(async (req: NextRequest, user, context) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const { id } = await context.params;
    const body = await req.json();

    const parsed = UpdateSalarySchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => i.message).join(", ");
      return badRequest(issues);
    }

    const updated = await updateHrmSalary(auth.companyId, id, parsed.data);
    if (!updated) {
      return notFound("Salary record not found in your company");
    }

    return ok(updated, "Salary record updated successfully");
  } catch (err: any) {
    if (err?.message?.includes("locked")) {
      return badRequest(err.message);
    }
    console.error("HRM Salary PATCH error:", err);
    return serverError(err.message || "Failed to update salary record");
  }
});
