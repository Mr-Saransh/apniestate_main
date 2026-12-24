import { NextRequest } from "next/server";
import { SignupSchema } from "@/modules/auth/auth.schema";
import { signupUser } from "@/modules/auth/auth.service";
import { validateBody } from "@/middleware/validate.middleware";
import { ok, conflict } from "@/lib/response";
import { serializeRefreshCookie } from "@/modules/auth/cookie.util";

export async function POST(req: NextRequest) {
  const parsed = await validateBody(req, SignupSchema);
  if ("error" in parsed) return parsed.error;

  let result;
  try {
    result = await signupUser(parsed.data);
  } catch (error: any) {
    return conflict("Unable to sign up. Check the code and account details.");
  }
  if (!result) return conflict("An account with this email already exists. Please sign in instead.");

  const refreshCookie = serializeRefreshCookie(req, result.refreshToken);

  const response = ok(
    {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
      memberships: result.memberships,
    },
    "Signup successful"
  );
  response.headers.set("Set-Cookie", refreshCookie);
  return response;
}
