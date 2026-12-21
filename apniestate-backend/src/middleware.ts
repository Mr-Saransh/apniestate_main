import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const DEFAULT_PROD_ORIGINS = [
  "https://build.apniestate.com",
  "https://www.build.apniestate.com",
  "https://app.apniestate.com",
  "https://apniestate.com",
  "https://www.apniestate.com",
];

const DEV_ORIGIN_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
const APNIESTATE_VERCEL_ORIGIN_PATTERN = /^https:\/\/(?:apniestate|apni-estate)(?:-[a-z0-9-]+)*\.vercel\.app$/i;

function normalizeOrigin(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

function getConfiguredOrigins(): string[] {
  const raw = [
    process.env.FRONTEND_URL,
    process.env.CORS_ORIGINS,
  ]
    .filter(Boolean)
    .join(",");

  return raw
    .split(",")
    .map(normalizeOrigin)
    .filter((value): value is string => Boolean(value));
}

function isOriginAllowed(origin: string, configuredOrigins: string[]): boolean {
  const cleanOrigin = normalizeOrigin(origin) || origin.replace(/\/+$/, "");
  if (configuredOrigins.includes(cleanOrigin) || DEFAULT_PROD_ORIGINS.includes(cleanOrigin)) {
    return true;
  }
  if (APNIESTATE_VERCEL_ORIGIN_PATTERN.test(cleanOrigin)) {
    return true;
  }
  if (process.env.NODE_ENV !== "production" && DEV_ORIGIN_PATTERN.test(cleanOrigin)) {
    return true;
  }
  return false;
}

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
