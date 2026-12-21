import { consumeOtp } from "@/modules/auth/token.util";
import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { ok, badRequest } from "@/lib/response";
import { acceptInvitation, rejectInvitation, approveInvitation, cancelInvitation, resendInvitation } from "@/modules/invitations/invitations.service";

export const PATCH = withAuth(async (req, user, context) => {
  const params = await context.params;
  const { id } = params;
  const body = await req.json();
  const { action } = body;

  try {
    switch (action) {
      case "accept":
        // A password assigned by another company does not prove mailbox ownership.
        if (!user.email || typeof body.otp !== "string" || !await consumeOtp(user.email, "invitation", body.otp))
          return badRequest("Verify your email with a valid invitation code.");
        await acceptInvitation(id, user.sub, user.email);
        return ok(null, "Invitation accepted");
        
      case "reject":
        await rejectInvitation(id, user.email);
        return ok(null, "Invitation rejected");
        
      case "approve":
        if (!user.company_id || user.role !== "BUILDER") return badRequest("Unauthorized");
        await approveInvitation(id, user.company_id);
        return ok(null, "Invitation approved");
        
      case "cancel":
        if (!user.company_id || user.role !== "BUILDER") return badRequest("Unauthorized");
        await cancelInvitation(id, user.company_id);
        return ok(null, "Invitation cancelled");
        
      case "resend":
        if (!user.company_id || user.role !== "BUILDER") return badRequest("Unauthorized");
        await resendInvitation(id, user.company_id);
        return ok(null, "Invitation resent");
        
      default:
        return badRequest("Invalid action");
    }
  } catch (error: any) {
    return badRequest(error.message || "Action failed");
  }
});
