import { NextRequest } from "next/server";
import { refreshUserTokens } from "@/modules/auth/auth.service";
import { ok, unauthorized, serverError } from "@/lib/response";
import { serializeRefreshCookie, isAllowedCookieRefreshRequest } from "@/modules/auth/cookie.util";

export async function POST(req: NextRequest) {
  // Explicit client tokens take priority. Never silently substitute a
  // different cookie session when a client presents a revoked token.
  const body = await req.json().catch(() => null);
  const explicitToken =
    body?.refreshToken ??
    /^Bearer (\S+)$/i.exec(req.headers.get("authorization") || "")?.[1];
  const cookieToken = req.cookies.get("refresh_token")?.value;

  if (!explicitToken && cookieToken && !isAllowedCookieRefreshRequest(req)) {
    return unauthorized("Invalid origin for session refresh.");
  }

  const token = explicitToken ?? cookieToken;
  if (!token || typeof token !== "string") return unauthorized();

  let result;
  try {
    result = await refreshUserTokens(token);
  } catch (error: any) {
    console.error("[auth/refresh] Error:", error?.code || error?.name || "UNKNOWN", error?.message);
    return serverError("Session refresh service temporarily unavailable.");
  }

  if (!result) {
    return unauthorized("Invalid or expired session. Please log in again.");
  }

  const refreshCookie = serializeRefreshCookie(req, result.refreshToken);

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
