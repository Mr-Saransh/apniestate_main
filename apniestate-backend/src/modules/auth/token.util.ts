import { createHash, createHmac, randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { secret } from "@/lib/jwt";

// Refresh JWTs have high entropy and exceed bcrypt's 72-byte input limit.
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const digest = (parts: string[]) =>
  createHmac("sha256", secret("JWT_SECRET")).update(JSON.stringify(parts)).digest("hex");

export function otpHash(email: string, purpose: string, otp: string) {
  return digest(["otp", purpose, email.trim().toLowerCase(), otp.trim()]);
}

export async function allowAttempt(action: string, target: string, max: number, seconds = 900) {
  const key = digest(["limit", action, target.trim().toLowerCase()]);
  const now = new Date();
  const reset = new Date(now.getTime() + seconds * 1000);
  // Atomic across Vercel instances. Reuse one row per subject.
  const rows = await prisma.$queryRaw<{ attempts: number }[]>`INSERT INTO "auth_rate_limits" ("key","attempts","reset_at")
    VALUES (${key},1,${reset}) ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE WHEN "auth_rate_limits"."reset_at" <= ${now} THEN 1 ELSE "auth_rate_limits"."attempts" + 1 END,
      "reset_at" = CASE WHEN "auth_rate_limits"."reset_at" <= ${now} THEN ${reset} ELSE "auth_rate_limits"."reset_at" END
    RETURNING "attempts"`;
  // Amortize expiry cleanup without a worker or a separate service.
  if (rows[0].attempts === 1 && randomInt(100) === 0) {
    await prisma.authRateLimit.deleteMany({ where: { reset_at: { lt: now } } });
  }
  return rows[0].attempts <= max;
}

export async function consumeOtp(email: string, purpose: string, otp: string) {
  email = email.trim().toLowerCase();
  if (!email || !await allowAttempt("verify", email, 5)) return false;
  const result = await prisma.otpVerification.deleteMany({
    where: { email, otp: otpHash(email, purpose, otp), expires_at: { gt: new Date() } },
  });
  return result.count === 1;
}
