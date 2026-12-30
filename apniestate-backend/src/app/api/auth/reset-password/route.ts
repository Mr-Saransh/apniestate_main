import { NextRequest } from "next/server";
import { validateBody } from "@/middleware/validate.middleware";
import { ResetPasswordSchema } from "@/modules/auth/auth.schema";
import {
  completePasswordReset,
  getClientIp,
  InvalidResetError,
  RateLimitError,
} from "@/modules/auth/password-reset.service";
import { serializeRefreshCookie } from "@/modules/auth/cookie.util";
import { badRequest, ok, serverError } from "@/lib/response";

export async function POST(req: NextRequest) {
  const parsed = await validateBody(req, ResetPasswordSchema);
  if ("error" in parsed) return parsed.error;

  try {
    await completePasswordReset(parsed.data, { ip: getClientIp(req) });
    const response = ok(null, "Your password has been updated. Please sign in with your new password.");
    response.headers.set("Set-Cookie", serializeRefreshCookie(req, "", true));
    return response;
  } catch (error: any) {
    if (error instanceof RateLimitError) {
      return Response.json(
        { success: false, error: { code: "RATE_LIMITED", message: error.message } },
        {
          status: 429,
          headers: { "Retry-After": String(error.retryAfterSeconds), "Cache-Control": "no-store" },
        }
      );
    }
    if (error instanceof InvalidResetError) {
      return badRequest(error.message);
    }
    console.error("[auth/reset-password] Error:", error?.code || error?.name || "UNKNOWN", error?.message);
    return serverError("Unable to update password right now.");
  }
}
