import type { NextRequest } from "next/server";
import { serialize } from "cookie";
import { isOriginAllowed } from "@/lib/cors-origins";

export const REFRESH_TOKEN_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // Rolling 30-day session

export function serializeRefreshCookie(req: NextRequest, token: string, clear = false): string {
  const origin = req.headers.get("origin");
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").toLowerCase();
  const proto = (req.headers.get("x-forwarded-proto") || req.nextUrl?.protocol?.replace(":", "") || "").toLowerCase();

  let isCrossSite = false;
  let isHttps = proto === "https" || process.env.NODE_ENV === "production";

  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.protocol === "https:") {
        isHttps = true;
      }
      if (host && originUrl.host.toLowerCase() !== host) {
        isCrossSite = true;
      }
    } catch {
      // Malformed origin stays conservative
    }
  }

  // Browsers (including Android Chrome & iOS WebKit/Safari) ignore cross-origin
  // SameSite=Lax cookies; cross-site HTTPS requires SameSite=None; Secure.
  const sameSite = isCrossSite && isHttps ? "none" : "lax";
  const secure = sameSite === "none" || isHttps;

  return serialize("refresh_token", clear ? "" : token, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/api/auth",
    maxAge: clear ? 0 : REFRESH_TOKEN_MAX_AGE_SECONDS,
  });
}

export function isAllowedCookieRefreshRequest(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").toLowerCase();
  try {
    const originUrl = new URL(origin);
    if (host && originUrl.host.toLowerCase() === host) {
      return true;
    }
  } catch {
    return false;
  }
  return isOriginAllowed(origin);
}
