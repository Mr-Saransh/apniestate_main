import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import { getCompanySettingJson } from "@/lib/company-settings";

const HARD_EXCLUDED_EMAILS = new Set(["admin@gmail.com"]);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface EmailDispatchOptions {
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  fromName?: string;
  emailType: "WEEKLY_BUILDER_REPORT" | "SALARY_SLIP" | "OTP" | "INVITATION" | "CHANNEL_PARTNER" | "SYSTEM";
  companyId?: string | null;
  recipientUserId?: string | null;
  idempotencyKey?: string;
  referenceType?: string;
  referenceId?: string;
  metadata?: Record<string, any>;
  attachments?: EmailAttachment[];
  /** Optional injected sender (used in automated verification/tests so no real emails are sent) */
  transportOverride?: { sendMail: (mail: any) => Promise<{ messageId?: string }> };
}

export interface EmailDispatchResult {
  ok: boolean;
  status: "SENT" | "FAILED" | "EXCLUDED" | "SKIPPED";
  idempotent?: boolean;
  logId?: string;
  messageId?: string;
  error?: string;
}

export function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || "smtp.zoho.in").replace(/^["']|["']$/g, "").trim();
  const port = Number((process.env.SMTP_PORT || "465").toString().replace(/^["']|["']$/g, "").trim()) || 465;
  const user = (process.env.SMTP_USER || "").replace(/^["']|["']$/g, "").trim();
  const pass = (process.env.SMTP_PASS || "").replace(/^["']|["']$/g, "").trim();
  return { host, port, user, pass };
}

function getTransporter() {
  const cfg = getSmtpConfig();
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    requireTLS: cfg.port !== 465,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    tls: {
      rejectUnauthorized: true,
    },
    connectionTimeout: 10000,
    socketTimeout: 15000,
  });
}

/**
 * Central email exclusion check enforced before any email leaves the system.
 * Always blocks hardcoded demo addresses (including admin@gmail.com),
 * env-configured EXCLUDED_EMAILS, and optional organization-level CompanySetting EXCLUDED_EMAILS.
 */
export async function isEmailExcluded(
  email?: string | null,
  companyId?: string | null
): Promise<{ excluded: boolean; reason?: string }> {
  if (!email) return { excluded: true, reason: "Missing recipient email address" };
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) {
    return { excluded: true, reason: "Invalid email address format" };
  }

  if (HARD_EXCLUDED_EMAILS.has(normalized)) {
    return { excluded: true, reason: `Address "${normalized}" is centrally excluded from application emails.` };
  }

  const envList = (process.env.EXCLUDED_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (envList.includes(normalized)) {
    return { excluded: true, reason: `Address "${normalized}" is excluded via EXCLUDED_EMAILS configuration.` };
  }

  if (companyId) {
    try {
      const val = await getCompanySettingJson<any>(companyId, "EXCLUDED_EMAILS", []);
      const list = Array.isArray(val)
        ? val.map((v) => String(v).trim().toLowerCase())
        : typeof val === "object" && val !== null && Array.isArray(val.emails)
        ? val.emails.map((v: any) => String(v).trim().toLowerCase())
        : [];
      if (list.includes(normalized)) {
        return { excluded: true, reason: `Address "${normalized}" is excluded for this organization.` };
      }
    } catch {
      // Non-fatal setting lookup error
    }
  }

  return { excluded: false };
}

/**
 * Central email dispatcher handling exclusion checks, idempotency, delivery logs, and sandbox mode.
 */
export async function dispatchEmail(options: EmailDispatchOptions): Promise<EmailDispatchResult> {
  const normalizedTo = (options.to || "").trim().toLowerCase();

  try {
    if (options.idempotencyKey) {
      let prior = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          prior = await prisma.emailDeliveryLog.findUnique({
            where: { idempotency_key: options.idempotencyKey },
          });
          break;
        } catch (dbErr) {
          if (attempt === 1) throw dbErr;
          await new Promise((r) => setTimeout(r, 300));
        }
      }
      if (prior && prior.status === "SENT") {
        return {
          ok: true,
          status: "SKIPPED",
          idempotent: true,
          logId: prior.id,
          messageId: prior.provider_msg_id || undefined,
        };
      }
    }

    const excl = await isEmailExcluded(normalizedTo, options.companyId);
    if (excl.excluded) {
      const log = await prisma.emailDeliveryLog
        .upsert({
          where: options.idempotencyKey
            ? { idempotency_key: options.idempotencyKey }
            : { id: `__nonexistent_${Date.now()}` },
          update: {
            status: "EXCLUDED",
            error_message: excl.reason,
            updated_at: new Date(),
          },
          create: {
            company_id: options.companyId || null,
            recipient_email: normalizedTo || "invalid",
            recipient_user_id: options.recipientUserId || null,
            email_type: options.emailType,
            subject: options.subject,
            status: "EXCLUDED",
            idempotency_key: options.idempotencyKey || null,
            reference_type: options.referenceType || null,
            reference_id: options.referenceId || null,
            error_message: excl.reason,
            metadata: options.metadata || undefined,
          },
        })
        .catch(() => null);

      console.info(`[Mailer] Skipped excluded address (${normalizedTo}): ${excl.reason}`);
      return {
        ok: false,
        status: "EXCLUDED",
        logId: log?.id,
        error: excl.reason,
      };
    }

    const cfg = getSmtpConfig();
    const isDryRun = process.env.NODE_ENV !== "production" && process.env.MAILER_DRY_RUN === "true" && !options.transportOverride;
    if (!isDryRun && !options.transportOverride && (!cfg.user || !cfg.pass)) throw new Error("Email configuration missing");
    const transporter = options.transportOverride || getTransporter();

    const mailOptions = {
      from: `"${options.fromName || "Apniestate"}" <${cfg.user}>`,
      to: normalizedTo,
      ...(options.replyTo ? { replyTo: options.replyTo } : {}),
      subject: options.subject,
      html: options.html,
      attachments: options.attachments?.map((att) => ({
        filename: att.filename,
        content: att.content,
        contentType: att.contentType || "application/pdf",
      })),
    };

    let info: { messageId?: string } = { messageId: "dry-run-message-id" };
    if (!isDryRun) {
      info = await transporter.sendMail(mailOptions);
    } else {
      console.info(`[Mailer DRY-RUN] Would send ${options.emailType} to ${normalizedTo}: "${options.subject}"`);
    }

    let sentLog: { id: string } | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const logPayload = {
          company_id: options.companyId || null,
          recipient_email: normalizedTo,
          recipient_user_id: options.recipientUserId || null,
          email_type: options.emailType,
          subject: options.subject,
          status: "SENT" as const,
          idempotency_key: options.idempotencyKey || null,
          reference_type: options.referenceType || null,
          reference_id: options.referenceId || null,
          provider_msg_id: info.messageId || null,
          metadata: options.metadata || undefined,
          sent_at: new Date(),
        };
        sentLog = options.idempotencyKey
          ? await prisma.emailDeliveryLog.upsert({
              where: { idempotency_key: options.idempotencyKey },
              update: {
                status: "SENT",
                provider_msg_id: info.messageId || null,
                error_message: null,
                sent_at: new Date(),
                metadata: options.metadata || undefined,
              },
              create: logPayload,
              select: { id: true },
            })
          : await prisma.emailDeliveryLog.create({
              data: logPayload,
              select: { id: true },
            });
        break;
      } catch (logErr) {
        if (attempt === 1) console.error("[Mailer] Failed to persist EmailDeliveryLog:", logErr);
        else await new Promise((r) => setTimeout(r, 300));
      }
    }

    return {
      ok: true,
      status: "SENT",
      logId: sentLog?.id,
      messageId: info.messageId,
    };
  } catch (error: any) {
    const errMsg = error?.message || "Email delivery failed";
    console.error(`[Mailer] Error delivering ${options.emailType} to ${normalizedTo}:`, errMsg);

    const failLog = await prisma.emailDeliveryLog
      .upsert({
        where: options.idempotencyKey
          ? { idempotency_key: options.idempotencyKey }
          : { id: `__nonexistent_fail_${Date.now()}` },
        update: {
          status: "FAILED",
          error_message: errMsg,
          metadata: options.metadata || undefined,
        },
        create: {
          company_id: options.companyId || null,
          recipient_email: normalizedTo || "unknown",
          recipient_user_id: options.recipientUserId || null,
          email_type: options.emailType,
          subject: options.subject,
          status: "FAILED",
          idempotency_key: options.idempotencyKey || null,
          reference_type: options.referenceType || null,
          reference_id: options.referenceId || null,
          error_message: errMsg,
          metadata: options.metadata || undefined,
        },
      })
      .catch(() => null);

    return {
      ok: false,
      status: "FAILED",
      logId: failLog?.id,
      error: errMsg,
    };
  }
}

export const mailerService = {
  isEmailExcluded,
  dispatchEmail,

  async sendOtpEmail(to: string, otp: string) {
    const res = await dispatchEmail({
      to,
      subject: "Your OTP Code for Apniestate",
      fromName: "Apniestate Tech",
      emailType: "OTP",
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px;">
          <h2>Apniestate Authentication</h2>
          <p>Your One-Time Password (OTP) for login/registration is:</p>
          <h1 style="color: #4F46E5; letter-spacing: 5px;">${otp}</h1>
          <p>This code is valid for 10 minutes. Do not share it with anyone.</p>
        </div>
      `,
    });
    return res.ok;
  },

  async sendChannelPartnerWelcomeEmail(
    to: string,
    partnerName: string,
    referralCode: string,
    companyName: string = "Apniestate"
  ) {
    const res = await dispatchEmail({
      to,
      subject: `Welcome as Channel Partner - Your Referral Code: ${referralCode}`,
      fromName: "Apniestate Partnerships",
      emailType: "CHANNEL_PARTNER",
      html: `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: auto; padding: 30px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff;">
          <div style="text-align: center; margin-bottom: 24px;">
            <h2 style="color: #1e293b; margin: 0; font-size: 24px;">Welcome to ${companyName} Channel Partner Network</h2>
            <p style="color: #64748b; font-size: 14px; margin-top: 6px;">We are excited to partner with you!</p>
          </div>
          <p style="color: #334155; font-size: 15px;">Hello <strong>${partnerName}</strong>,</p>
          <p style="color: #334155; font-size: 15px; line-height: 1.6;">
            You have been registered as an official Channel Partner. You can now refer clients and close real estate deals to earn attractive commissions.
          </p>
          <div style="background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%); border: 1px solid #bfdbfe; border-radius: 12px; padding: 20px; text-align: center; margin: 24px 0;">
            <span style="font-size: 12px; font-weight: bold; color: #1e40af; text-transform: uppercase; letter-spacing: 1px;">Your Exclusive Referral Code</span>
            <h1 style="color: #1d4ed8; letter-spacing: 4px; font-size: 32px; margin: 8px 0 4px 0;">${referralCode}</h1>
            <p style="color: #3b82f6; font-size: 12px; margin: 0;">Share this code with your clients or team when booking properties</p>
          </div>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
          <p style="color: #94a3b8; font-size: 11px; text-align: center; margin: 0;">
            &copy; ${new Date().getFullYear()} ${companyName}. All rights reserved.
          </p>
        </div>
      `,
    });
    return res.ok;
  },

  async sendUserInvitationEmail(data: {
    to: string;
    role: string;
    companyName: string;
    inviterName: string;
    inviteLink?: string;
    companyId?: string | null;
  }) {
    const inviteUrl =
      data.inviteLink ||
      `${process.env.FRONTEND_URL || "https://build.apniestate.com"}/auth/register?email=${encodeURIComponent(data.to)}`;
    const formattedRole = data.role === "SITE_SUPERVISOR" ? "Site Supervisor / Engineer" : data.role.replace(/_/g, " ");

    const res = await dispatchEmail({
      to: data.to,
      subject: `You've been invited to join ${data.companyName} on Apniestate`,
      fromName: "Apniestate",
      emailType: "INVITATION",
      companyId: data.companyId,
      html: `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: auto; padding: 30px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff;">
          <div style="text-align: center; margin-bottom: 24px;">
            <h2 style="color: #0f172a; margin: 0; font-size: 24px;">Join ${data.companyName} on Apniestate</h2>
            <p style="color: #64748b; font-size: 14px; margin-top: 6px;">Construction ERP & Real Estate Platform</p>
          </div>
          <p style="color: #334155; font-size: 15px;">Hello,</p>
          <p style="color: #334155; font-size: 15px; line-height: 1.6;">
            <strong>${data.inviterName}</strong> has invited you to collaborate in <strong>${data.companyName}</strong> on the Apniestate platform with the role of:
          </p>
          <div style="background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); border: 1px solid #bbf7d0; border-radius: 12px; padding: 16px; text-align: center; margin: 20px 0;">
            <span style="font-size: 12px; font-weight: bold; color: #166534; text-transform: uppercase; letter-spacing: 1px;">Assigned Role</span>
            <h3 style="color: #15803d; font-size: 20px; margin: 4px 0 0 0;">${formattedRole}</h3>
          </div>
          <div style="text-align: center; margin: 28px 0;">
            <a href="${inviteUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 15px; display: inline-block;">
              Accept Invitation & Access Workspace
            </a>
          </div>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
          <p style="color: #94a3b8; font-size: 11px; text-align: center; margin: 0;">
            &copy; ${new Date().getFullYear()} ${data.companyName}. Powered by Apniestate.
          </p>
        </div>
      `,
    });
    return res.ok;
  },

  async sendSalarySlipEmail(params: {
    to: string;
    companyId: string;
    companyName: string;
    employeeName: string;
    payrollMonth: string;
    netPayFormatted: string;
    slipNumber: string;
    salaryId: string;
    pdfBuffer: Buffer;
    idempotencyKey?: string;
    transportOverride?: EmailDispatchOptions["transportOverride"];
  }) {
    return dispatchEmail({
      to: params.to,
      subject: `Salary Slip (${params.payrollMonth}) — ${params.companyName} [${params.slipNumber}]`,
      fromName: params.companyName,
      emailType: "SALARY_SLIP",
      companyId: params.companyId,
      referenceType: "HRM_SALARY",
      referenceId: params.salaryId,
      idempotencyKey: params.idempotencyKey,
      transportOverride: params.transportOverride,
      metadata: {
        payrollMonth: params.payrollMonth,
        slipNumber: params.slipNumber,
        netPay: params.netPayFormatted,
      },
      attachments: [
        {
          filename: `Salary_Slip_${params.payrollMonth}_${params.employeeName.replace(/[^a-zA-Z0-9]+/g, "_")}.pdf`,
          content: params.pdfBuffer,
          contentType: "application/pdf",
        },
      ],
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff; color: #0f172a;">
          <h2 style="margin: 0 0 6px 0; font-size: 20px;">Salary Payment Confirmation & Payslip</h2>
          <p style="margin: 0 0 18px 0; color: #64748b; font-size: 13px;">${params.companyName} · Slip #${params.slipNumber}</p>
          <p style="font-size: 14px; line-height: 1.5;">Hello <strong>${params.employeeName}</strong>,</p>
          <p style="font-size: 14px; line-height: 1.5;">
            Your salary payment for <strong>${params.payrollMonth}</strong> has been marked as paid in our payroll records.
            Please find your official PDF salary slip attached to this email.
          </p>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin: 18px 0;">
            <p style="margin: 0; font-size: 12px; color: #64748b;">NET PAYABLE SALARY RECORDED</p>
            <p style="margin: 4px 0 0 0; font-size: 22px; font-weight: bold; color: #0f172a;">${params.netPayFormatted}</p>
          </div>
          <p style="font-size: 12px; color: #64748b; margin-top: 20px;">
            If you have any questions regarding your payslip, please reach out to HR or Finance.
          </p>
        </div>
      `,
    });
  },

  async sendPasswordResetOtpEmail(params: {
    to: string;
    otp: string;
    recipientName?: string | null;
    recipientUserId?: string | null;
    companyId?: string | null;
    requestedAtIst?: string;
    transportOverride?: EmailDispatchOptions["transportOverride"];
  }) {
    const safeName = params.recipientName ? escapeHtml(params.recipientName.trim()) : "";
    const safeOtp = escapeHtml(params.otp);
    const requestedAt = escapeHtml(
      params.requestedAtIst ||
        new Date().toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          dateStyle: "medium",
          timeStyle: "short",
        }) + " IST"
    );

    return dispatchEmail({
      to: params.to,
      subject: `${params.otp} is your Apniestate password reset code`,
      fromName: "Apniestate Security",
      emailType: "OTP",
      companyId: params.companyId || null,
      recipientUserId: params.recipientUserId || null,
      referenceType: "PASSWORD_RESET",
      referenceId: params.recipientUserId || undefined,
      transportOverride: params.transportOverride,
      metadata: {
        purpose: "password_reset",
        requestedAt,
      },
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f8fafc; padding: 32px 16px;">
          <div style="max-width: 540px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden;">
            <div style="background: linear-gradient(135deg, #0a3d91 0%, #2648e7 100%); padding: 24px 28px; color: #ffffff;">
              <p style="margin: 0; font-size: 12px; letter-spacing: 1.2px; text-transform: uppercase; opacity: 0.85;">Account Security</p>
              <h1 style="margin: 6px 0 0 0; font-size: 20px; font-weight: 700;">Password Reset Verification</h1>
            </div>
            <div style="padding: 28px; color: #1e293b;">
              <p style="margin: 0 0 14px 0; font-size: 15px;">Hello${safeName ? ` <strong>${safeName}</strong>` : ""},</p>
              <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #334155;">
                We received a request to reset the password for your Apniestate account (requested on ${requestedAt}). Use the one-time verification code below to continue:
              </p>
              <div style="background-color: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 10px; padding: 18px 16px; text-align: center; margin: 0 0 22px 0;">
                <div style="font-size: 11px; font-weight: 700; color: #475569; letter-spacing: 1.2px; text-transform: uppercase; margin-bottom: 8px;">6-Digit Verification Code</div>
                <div style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #0f172a;">${safeOtp}</div>
              </div>
              <div style="background-color: #fffbeb; border-left: 3px solid #f59e0b; padding: 12px 14px; border-radius: 4px; margin-bottom: 18px;">
                <p style="margin: 0; font-size: 13px; color: #78350f; line-height: 1.5;">
                  <strong>Valid for 10 minutes • Single-use only.</strong> Never share this code with anyone. Apniestate team members will never ask for your verification code.
                </p>
              </div>
              <p style="margin: 0; font-size: 13px; color: #64748b; line-height: 1.5;">
                Didn't request a password reset? You can safely ignore this email — your password will remain unchanged and active sessions will stay protected.
              </p>
            </div>
            <div style="padding: 16px 28px; background-color: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #94a3b8;">
                Automated security message from Apniestate &bull; Do not reply to this email
              </p>
            </div>
          </div>
        </div>
      `,
    });
  },

  async sendPasswordChangedEmail(params: {
    to: string;
    recipientName?: string | null;
    recipientUserId?: string | null;
    companyId?: string | null;
    changedAtIst?: string;
    transportOverride?: EmailDispatchOptions["transportOverride"];
  }) {
    const safeName = params.recipientName ? escapeHtml(params.recipientName.trim()) : "";
    const changedAt = escapeHtml(
      params.changedAtIst ||
        new Date().toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          dateStyle: "medium",
          timeStyle: "short",
        }) + " IST"
    );

    return dispatchEmail({
      to: params.to,
      subject: "Your Apniestate password was changed",
      fromName: "Apniestate Security",
      emailType: "SYSTEM",
      companyId: params.companyId || null,
      recipientUserId: params.recipientUserId || null,
      referenceType: "PASSWORD_RESET_CONFIRM",
      referenceId: params.recipientUserId || undefined,
      transportOverride: params.transportOverride,
      metadata: {
        purpose: "password_changed_alert",
        changedAt,
      },
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f8fafc; padding: 32px 16px;">
          <div style="max-width: 540px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden;">
            <div style="background-color: #0f172a; padding: 22px 28px; color: #ffffff;">
              <p style="margin: 0; font-size: 12px; letter-spacing: 1.2px; text-transform: uppercase; color: #94a3b8;">Security Alert</p>
              <h1 style="margin: 6px 0 0 0; font-size: 20px; font-weight: 700;">Password Successfully Updated</h1>
            </div>
            <div style="padding: 28px; color: #1e293b;">
              <p style="margin: 0 0 14px 0; font-size: 15px;">Hello${safeName ? ` <strong>${safeName}</strong>` : ""},</p>
              <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
                Your Apniestate account password was changed on <strong>${changedAt}</strong>.
              </p>
              <p style="margin: 0 0 18px 0; font-size: 14px; line-height: 1.6; color: #334155;">
                For your protection, all previously signed-in sessions across web browsers and mobile devices have been signed out automatically.
              </p>
              <div style="background-color: #fef2f2; border-left: 3px solid #ef4444; padding: 12px 14px; border-radius: 4px;">
                <p style="margin: 0; font-size: 13px; color: #991b1b; line-height: 1.5;">
                  <strong>Wasn't you?</strong> Contact your organization administrator or Apniestate support immediately to secure your account.
                </p>
              </div>
            </div>
            <div style="padding: 16px 28px; background-color: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #94a3b8;">
                Automated security message from Apniestate &bull; Do not reply to this email
              </p>
            </div>
          </div>
        </div>
      `,
    });
  },
};
