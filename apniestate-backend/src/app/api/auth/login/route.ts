import { allowAttempt } from "@/modules/auth/token.util";
import { NextRequest } from "next/server";
import { LoginSchema } from "@/modules/auth/auth.schema";
import { loginUser } from "@/modules/auth/auth.service";
import { validateBody } from "@/middleware/validate.middleware";
import { ok, unauthorized } from "@/lib/response";
import { serialize } from "cookie";

export async function POST(req: NextRequest) {
  const parsed = await validateBody(req, LoginSchema);
  if ("error" in parsed) return parsed.error;

  let result;
  try {
    if (!await allowAttempt("login", parsed.data.identifier, 20)) return unauthorized();
    result = await loginUser(parsed.data);
  } catch (error: any) {
    return unauthorized();
  }
  
  if (!result) return unauthorized("Invalid ID or password");

  const refreshCookie = serialize("refresh_token", result.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 30 * 24 * 60 * 60,
  });

  const response = ok(
    {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
      memberships: result.memberships,
    },
    "Login successful"
  );
  response.headers.set("Set-Cookie", refreshCookie);
  return response;
}

