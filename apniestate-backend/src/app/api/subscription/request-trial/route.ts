import { NextRequest } from "next/server";
import { withAuth, invalidateAuthUserCache } from "@/middleware/auth.middleware";
import { invalidateEntitlementsCache } from "@/modules/subscription/entitlement.service";
import { requestTrial } from "@/modules/subscription/subscription.service";
import { ok, badRequest } from "@/lib/response";

export const POST = withAuth(async (_req: NextRequest, user) => {
  try {
    const result = await requestTrial(user.sub, user.sid!, user.role);
    invalidateAuthUserCache(user.sub);
    invalidateEntitlementsCache(user.company_id);
    return ok(result, "15-day Enterprise trial request submitted. Pending admin approval.");
  } catch (err: any) {
    return badRequest(err.message || "Failed to request trial");
  }
});
