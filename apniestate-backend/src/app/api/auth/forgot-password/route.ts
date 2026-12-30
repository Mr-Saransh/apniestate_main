import { NextRequest } from "next/server";
import { validateBody } from "@/middleware/validate.middleware";
import { ForgotPasswordSchema } from "@/modules/auth/auth.schema";
import {
  DeliveryUnavailableError,
  getClientIp,
  RateLimitError,
  requestPasswordReset,
} from "@/modules/auth/password-reset.service";
import { ok, serverError } from "@/lib/response";

export async function POST(req: NextRequest) {
  const parsed = await validateBody(req, ForgotPasswordSchema);
  if ("error" in parsed) return parsed.error;

  try {
    const result = await requestPasswordReset(parsed.data.email, { ip: getClientIp(req) });
    return ok(
      { cooldownSeconds: result.cooldownSeconds },
      "If an active account exists with this email, a 6-digit verification code has been sent."
    );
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
    if (error instanceof DeliveryUnavailableError) {
      return Response.json(
        { success: false, error: { code: "SERVICE_UNAVAILABLE", message: error.message } },
        { status: 503 }
      );
    }
    console.error("[auth/forgot-password] Error:", error?.code || error?.name || "UNKNOWN", error?.message);
    return serverError("Unable to process password reset request right now.");
  }
}
