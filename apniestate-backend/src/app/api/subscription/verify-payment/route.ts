import { NextRequest } from "next/server";
import { withAuth, invalidateAuthUserCache } from "@/middleware/auth.middleware";
import { invalidateEntitlementsCache } from "@/modules/subscription/entitlement.service";
import { validateBody } from "@/middleware/validate.middleware";
import { PaySubscriptionSchema } from "@/modules/subscription/subscription.schema";
import { settleOrder } from "@/modules/subscription/subscription.service";
import { ok, badRequest, serverError } from "@/lib/response";

export const POST = withAuth(async (req: NextRequest, user) => {
  const parsed = await validateBody(req, PaySubscriptionSchema);
  if ("error" in parsed) return parsed.error;

  try {
    const result = await settleOrder(user, parsed.data, false);
    invalidateAuthUserCache(user.sub);
    invalidateEntitlementsCache(user.company_id);
    if ((result as any)?.subscription?.company_id) {
      invalidateEntitlementsCache((result as any).subscription.company_id);
    }

    const response = ok(result, "Subscription activated successfully");
    return response;
  } catch (err: any) {
    if (err.message?.includes("verification failed")) {
      return badRequest(err.message);
    }
    return serverError(err.message || "Failed to verify payment");
  }
});
