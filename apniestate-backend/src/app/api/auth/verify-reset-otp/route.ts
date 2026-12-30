import { NextRequest } from "next/server";
import { validateBody } from "@/middleware/validate.middleware";
import { VerifyResetOtpSchema } from "@/modules/auth/auth.schema";
import {
  getClientIp,
  InvalidResetError,
  RateLimitError,
  verifyResetOtp,
} from "@/modules/auth/password-reset.service";
import { badRequest, ok, serverError } from "@/lib/response";

export async function POST(req: NextRequest) {
  const parsed = await validateBody(req, VerifyResetOtpSchema);
  if ("error" in parsed) return parsed.error;

  try {
    const result = await verifyResetOtp(parsed.data.email, parsed.data.otp, { ip: getClientIp(req) });
    return ok(result, "Verification code confirmed.");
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
    console.error("[auth/verify-reset-otp] Error:", error?.code || error?.name || "UNKNOWN", error?.message);
    return serverError("Unable to verify code right now.");
  }
}
