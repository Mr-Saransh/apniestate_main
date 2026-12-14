import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, notFound, conflict, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { retrySalarySlipEmail } from "@/modules/hrm/salary-payment.service";

export const POST = withCrmAuth(async (_req: NextRequest, user, context) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const { id } = await context.params;
    const result = await retrySalarySlipEmail(auth.companyId, id, user.sub);
    return ok(result, "Salary slip delivery retried");
  } catch (err: any) {
    const msg = err?.message || "";
    if (msg.startsWith("NOT_FOUND:")) return notFound("Salary record");
    if (msg.startsWith("ALREADY_SENT:")) return conflict(msg.replace("ALREADY_SENT: ", ""));
    if (msg.startsWith("BAD_STATE:") || msg.startsWith("MISSING_EMAIL:")) {
      return badRequest(msg.replace(/^[A-Z_]+:\s*/, ""));
    }
    console.error("Retry salary slip email error:", err);
    return serverError(msg || "Failed to retry salary slip email");
  }
});
