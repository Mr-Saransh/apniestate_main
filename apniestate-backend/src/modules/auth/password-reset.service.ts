import { randomInt, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  passwordFingerprint,
  signPasswordResetToken,
  verifyPasswordResetToken,
} from "@/lib/jwt";
import { allowAttempt, otpHash } from "./token.util";
import { mailerService, type EmailDispatchOptions } from "./mailer.service";
import type { ResetPasswordInput } from "./auth.schema";

const RESET_OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_SECONDS = 60;

export class RateLimitError extends Error {
  status = 429;
  retryAfterSeconds: number;
  constructor(message: string, retryAfterSeconds = 60) {
    super(message);
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class InvalidResetError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = "InvalidResetError";
  }
}

export class DeliveryUnavailableError extends Error {
  status = 503;
  constructor(message: string) {
    super(message);
    this.name = "DeliveryUnavailableError";
  }
}

export interface RequestMeta {
  ip?: string | null;
}

export function getClientIp(req: NextRequest): string | null {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = req.headers.get("x-real-ip")?.trim();
  return fwd || real || null;
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * Initiates a password reset by issuing a single-use 6-digit OTP to an active email account.
 * Returns uniformly on unknown/inactive/excluded accounts so callers cannot enumerate users.
 */
export async function requestPasswordReset(
  rawEmail: string,
  meta?: RequestMeta,
  transportOverride?: EmailDispatchOptions["transportOverride"]
): Promise<{ cooldownSeconds: number; delivered: boolean }> {
  const email = rawEmail.trim().toLowerCase();

  if (meta?.ip && !(await allowAttempt("fp-send-ip", meta.ip, 15, 900))) {
    throw new RateLimitError("Too many requests from this network. Please try again in 15 minutes.", 900);
  }
  if (!(await allowAttempt("fp-cooldown", email, 1, RESEND_COOLDOWN_SECONDS))) {
    throw new RateLimitError(
      `Please wait ${RESEND_COOLDOWN_SECONDS} seconds before requesting another verification code.`,
      RESEND_COOLDOWN_SECONDS
    );
  }
  if (!(await allowAttempt("fp-send-email", email, 5, 900))) {
    throw new RateLimitError("Too many reset requests for this email. Please try again in 15 minutes.", 900);
  }

  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: {
      id: true,
      name: true,
      email: true,
      company_id: true,
      is_active: true,
      platform_controlled: true,
    },
  });

  // Never disclose whether an address exists, is deactivated, or is demo-controlled.
  if (!user || !user.email || !user.is_active || user.platform_controlled) {
    return { cooldownSeconds: RESEND_COOLDOWN_SECONDS, delivered: false };
  }

  const otp = randomInt(100000, 1000000).toString();
  const hashedOtp = otpHash(email, "reset", otp);
  const expires_at = new Date(Date.now() + RESET_OTP_TTL_MS);

  await prisma.otpVerification.upsert({
    where: { email },
    update: { otp: hashedOtp, expires_at },
    create: { email, otp: hashedOtp, expires_at },
  });

  const dispatchResult = await mailerService.sendPasswordResetOtpEmail({
    to: email,
    otp,
    recipientName: user.name,
    recipientUserId: user.id,
    companyId: user.company_id,
    transportOverride,
  });

  if (!dispatchResult.ok) {
    await prisma.otpVerification.deleteMany({ where: { email, otp: hashedOtp } }).catch(() => {});
    if (dispatchResult.status === "EXCLUDED") {
      return { cooldownSeconds: RESEND_COOLDOWN_SECONDS, delivered: false };
    }
    throw new DeliveryUnavailableError("Unable to send verification email right now. Please try again shortly.");
  }

  await prisma.activityLog
    .create({
      data: {
        user_id: user.id,
        company_id: user.company_id || null,
        entity_type: "AUTH",
        entity_id: user.id,
        action: "PASSWORD_RESET_REQUESTED",
        metadata: {
          ip: meta?.ip || null,
          requested_at: new Date().toISOString(),
        },
      },
    })
    .catch(() => {});

  return { cooldownSeconds: RESEND_COOLDOWN_SECONDS, delivered: true };
}

/**
 * Atomically consumes a 6-digit reset OTP and exchanges it for a short-lived,
 * single-use signed reset token cryptographically bound to the user's current password hash.
 */
export async function verifyResetOtp(
  rawEmail: string,
  rawOtp: string,
  meta?: RequestMeta
): Promise<{ resetToken: string; expiresInSeconds: number }> {
  const email = rawEmail.trim().toLowerCase();
  const otp = rawOtp.trim();

  if (meta?.ip && !(await allowAttempt("fp-verify-ip", meta.ip, 20, 900))) {
    throw new RateLimitError("Too many verification attempts from this network. Please wait 15 minutes.", 900);
  }
  if (!(await allowAttempt("fp-verify", email, 5, 900))) {
    throw new RateLimitError("Too many incorrect attempts. Please try again in 15 minutes.", 900);
  }

  const deleted = await prisma.otpVerification.deleteMany({
    where: { email, otp: otpHash(email, "reset", otp), expires_at: { gt: new Date() } },
  });
  if (deleted.count !== 1) {
    throw new InvalidResetError("Invalid or expired verification code.");
  }

  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: {
      id: true,
      email: true,
      password_hash: true,
      is_active: true,
      platform_controlled: true,
    },
  });

  if (!user || !user.email || !user.is_active || user.platform_controlled) {
    throw new InvalidResetError("Invalid or expired verification code.");
  }

  const excl = await mailerService.isEmailExcluded(email, null);
  if (excl.excluded) {
    throw new InvalidResetError("Invalid or expired verification code.");
  }

  const resetToken = signPasswordResetToken({
    sub: user.id,
    email,
    pwd_fp: passwordFingerprint(user.password_hash),
  });

  return { resetToken, expiresInSeconds: 600 };
}

/**
 * Completes a password reset using either a verified resetToken or a single-use email OTP,
 * atomically rotates password_hash, revokes all active RefreshToken sessions across devices,
 * and sends a security alert email.
 */
export async function completePasswordReset(
  input: ResetPasswordInput,
  meta?: RequestMeta,
  transportOverride?: EmailDispatchOptions["transportOverride"]
): Promise<{ email: string }> {
  if (meta?.ip && !(await allowAttempt("fp-complete-ip", meta.ip, 15, 900))) {
    throw new RateLimitError("Too many password reset attempts. Please try again later.", 900);
  }

  let user: {
    id: string;
    name: string;
    email: string | null;
    company_id: string | null;
    password_hash: string;
    is_active: boolean;
    platform_controlled: boolean;
  } | null = null;

  let cleanEmail = "";

  if ("resetToken" in input) {
    const claims = verifyPasswordResetToken(input.resetToken);
    if (!claims) {
      throw new InvalidResetError("Reset session has expired or is invalid. Please request a new code.");
    }
    cleanEmail = claims.email.trim().toLowerCase();

    user = await prisma.user.findUnique({
      where: { id: claims.sub },
      select: {
        id: true,
        name: true,
        email: true,
        company_id: true,
        password_hash: true,
        is_active: true,
        platform_controlled: true,
      },
    });

    if (
      !user ||
      !user.email ||
      user.email.trim().toLowerCase() !== cleanEmail ||
      !user.is_active ||
      user.platform_controlled
    ) {
      throw new InvalidResetError("Reset session is invalid for this account.");
    }

    const currentFp = passwordFingerprint(user.password_hash);
    if (!safeEqualStrings(currentFp, claims.pwd_fp)) {
      throw new InvalidResetError("This reset session has already been used. Please request a new code.");
    }
  } else {
    cleanEmail = input.email.trim().toLowerCase();
    const otp = input.otp.trim();

    if (!(await allowAttempt("fp-verify", cleanEmail, 5, 900))) {
      throw new RateLimitError("Too many incorrect attempts. Please try again in 15 minutes.", 900);
    }

    const deleted = await prisma.otpVerification.deleteMany({
      where: { email: cleanEmail, otp: otpHash(cleanEmail, "reset", otp), expires_at: { gt: new Date() } },
    });
    if (deleted.count !== 1) {
      throw new InvalidResetError("Invalid or expired verification code.");
    }

    user = await prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: "insensitive" } },
      select: {
        id: true,
        name: true,
        email: true,
        company_id: true,
        password_hash: true,
        is_active: true,
        platform_controlled: true,
      },
    });

    if (!user || !user.email || !user.is_active || user.platform_controlled) {
      throw new InvalidResetError("Invalid or expired verification code.");
    }
  }

  const sameAsOld = await bcrypt.compare(input.newPassword, user.password_hash);
  if (sameAsOld) {
    throw new InvalidResetError("New password must be different from your current password.");
  }

  const nextHash = await bcrypt.hash(input.newPassword, 10);

  await prisma.$transaction(async (tx) => {
    // Compare-and-swap on password_hash guarantees two concurrent replays cannot both succeed.
    const updated = await tx.user.updateMany({
      where: {
        id: user.id,
        password_hash: user.password_hash,
        is_active: true,
        platform_controlled: false,
      },
      data: { password_hash: nextHash },
    });

    if (updated.count !== 1) {
      throw new InvalidResetError("This reset session has already been used. Please request a new code.");
    }

    await tx.refreshToken.updateMany({
      where: { user_id: user.id, revoked: false },
      data: { revoked: true },
    });

    await tx.otpVerification.deleteMany({
      where: { email: cleanEmail },
    });

    await tx.activityLog.create({
      data: {
        user_id: user.id,
        company_id: user.company_id || null,
        entity_type: "AUTH",
        entity_id: user.id,
        action: "PASSWORD_RESET_COMPLETED",
        metadata: {
          ip: meta?.ip || null,
          revoked_sessions: true,
          reset_at: new Date().toISOString(),
        },
      },
    });
  });

  await mailerService
    .sendPasswordChangedEmail({
      to: cleanEmail,
      recipientName: user.name,
      recipientUserId: user.id,
      companyId: user.company_id,
      transportOverride,
    })
    .catch(() => {});

  return { email: cleanEmail };
}
