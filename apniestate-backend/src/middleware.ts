import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getConfiguredOrigins, isOriginAllowed } from "@/lib/cors-origins";

export function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const origin = req.headers.get("origin");
  const configuredOrigins = getConfiguredOrigins();
  const fallbackOrigin =
    configuredOrigins[0] ||
    (process.env.NODE_ENV === "production" ? "https://build.apniestate.com" : "http://localhost:5173");

  const allowedOrigin = origin && isOriginAllowed(origin, configuredOrigins) ? origin : fallbackOrigin;

  res.headers.set("Access-Control-Allow-Origin", allowedOrigin);
  res.headers.set("Vary", "Origin");
  res.headers.set("Access-Control-Allow-Credentials", "true");
  res.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, Cache-Control, Pragma, Expires, Idempotency-Key, X-Idempotency-Key, X-Offline-Sync"
  );
  res.headers.set("Access-Control-Max-Age", "86400");

  if (req.method === "OPTIONS") {
    return new NextResponse(null, { status: 204, headers: res.headers });
  }

  return res;
}

export const config = {
  matcher: "/api/:path*",
};
