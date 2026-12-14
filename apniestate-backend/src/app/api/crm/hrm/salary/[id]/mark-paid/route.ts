import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, badRequest, notFound, conflict, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { markSalaryAsPaid } from "@/modules/hrm/salary-payment.service";

export const POST = withCrmAuth(async (req: NextRequest, user, context) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));

    const result = await markSalaryAsPaid(auth.companyId, id, user.sub, {
      paid_at: body.paid_at,
      payment_method: body.payment_method,
      transaction_reference: body.transaction_reference,
      notes: body.notes,
      template_config: body.template_config,
    });

    return ok(result, "Salary marked as paid");
  } catch (err: any) {
    const msg = err?.message || "";
    if (msg.startsWith("NOT_FOUND:")) return notFound("Salary record");
    if (msg.startsWith("ALREADY_PAID:")) return conflict(msg.replace("ALREADY_PAID: ", ""));
    if (msg.includes("locked")) return badRequest(msg);
    console.error("Mark salary paid error:", err);
    return serverError(msg || "Failed to mark salary as paid");
  }
});
