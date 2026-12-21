import { NextRequest } from "next/server";
import { refreshUserTokens } from "@/modules/auth/auth.service";
import { ok, unauthorized } from "@/lib/response";
import { serialize } from "cookie";

export async function POST(req: NextRequest) {
  // Explicit client tokens take priority. Never silently substitute a
  // different cookie session when a client presents a revoked token.
  const body = await req.json().catch(() => null);
  const token = body?.refreshToken ?? req.cookies.get("refresh_token")?.value ??
    /^Bearer (\S+)$/i.exec(req.headers.get("authorization") || "")?.[1];

  if (!token || typeof token !== "string") return unauthorized();

  const result = await refreshUserTokens(token);
  if (!result) {
    return unauthorized("Invalid or expired session. Please log in again.");
  }

  const refreshCookie = serialize("refresh_token", result.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  });

  const response = ok(
    {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
      memberships: result.memberships,
    },
    "Session refreshed successfully"
  );
  response.headers.set("Set-Cookie", refreshCookie);
  return response;
}
