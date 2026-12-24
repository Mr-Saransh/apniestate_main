const DEFAULT_PROD_ORIGINS = [
  "https://build.apniestate.com",
  "https://www.build.apniestate.com",
  "https://app.apniestate.com",
  "https://apniestate.com",
  "https://www.apniestate.com",
];

const DEV_ORIGIN_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
const APNIESTATE_VERCEL_ORIGIN_PATTERN = /^https:\/\/(?:apniestate|apni-estate)(?:-[a-z0-9-]+)*\.vercel\.app$/i;

export function normalizeOrigin(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

export function getConfiguredOrigins(): string[] {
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

export function isOriginAllowed(origin: string, configuredOrigins: string[] = getConfiguredOrigins()): boolean {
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
