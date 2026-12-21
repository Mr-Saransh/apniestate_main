import { NextResponse, NextRequest } from "next/server";
import { allowAttempt } from "@/modules/auth/token.util";
import { LoginSchema } from "@/modules/auth/auth.schema";
import { loginUser } from "@/modules/auth/auth.service";
import { validateBody } from "@/middleware/validate.middleware";
import { ok, serverError, unauthorized } from "@/lib/response";
import { serialize } from "cookie";

export async function POST(req: NextRequest) {
  const parsed = await validateBody(req, LoginSchema);
  if ("error" in parsed) return parsed.error;

  let result;
  try {
    if (!await allowAttempt("login", parsed.data.identifier, 20)) {
      return NextResponse.json(
        { success: false, message: "Too many login attempts. Please wait a few minutes and try again." },
        { status: 429 }
      );
    }
    result = await loginUser(parsed.data);
  } catch (error: any) {
    console.error("[auth/login] Error:", error?.code || error?.name || "UNKNOWN", error?.message);
    if (error?.message === "Invalid signing configuration") {
      return serverError(
        "Server JWT configuration error: ensure JWT_SECRET and JWT_REFRESH_SECRET are distinct secrets of at least 32 characters."
      );
    }
    return serverError("Authentication service error. Please verify database and server configuration.");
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

