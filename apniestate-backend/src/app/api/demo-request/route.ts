import { NextRequest } from "next/server";
import { z } from "zod";
import { dispatchEmail } from "@/modules/auth/mailer.service";
import { ok, badRequest, serverError } from "@/lib/response";

const DemoRequestSchema = z.object({
  name: z.string().max(120).optional().default(""),
  countryCode: z
    .string()
    .trim()
    .regex(/^\+\d{1,4}$/, "Invalid country code")
    .optional()
    .default("+91"),
  phone: z
    .string()
    .trim()
    .min(7, "Please enter a valid mobile number")
    .max(20, "Mobile number is too long"),
  email: z.string().trim().email("Please enter a valid email address").max(160),
  source: z.string().max(80).optional().default("landing"),
  planInterest: z.string().max(80).optional(),
  website: z.string().optional(), // honeypot
});

function escapeHtml(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return badRequest("Invalid request body");
    }

    const parsed = DemoRequestSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message || "Please check your details and try again");
    }

    const { name, countryCode, phone, email, source, planInterest, website } = parsed.data;

    // Silent drop for automated honeypot submissions
    if (website && website.trim().length > 0) {
      return ok({ submitted: true }, "Demo request submitted");
    }

    const digitsOnly = phone.replace(/[^\d]/g, "");
    if (digitsOnly.length < 7 || digitsOnly.length > 15) {
      return badRequest("Please enter a valid 7 to 15 digit mobile number");
    }

    const cleanName = name.trim() || "Website Visitor";
    const fullPhone = `${countryCode} ${phone.trim()}`;
    const cleanEmail = email.trim().toLowerCase();
    const targetEmail = (process.env.DEMO_NOTIFICATION_EMAIL || "apniestateofficial@gmail.com").trim();
    const submittedAtIst = new Date().toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <div style="background: #0B132B; color: #ffffff; padding: 20px 24px;">
          <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #FCC300; font-weight: 700;">Apni Estate Lead Alert</div>
          <h2 style="margin: 6px 0 0; font-size: 20px; font-weight: 800;">New 10-Min Live Demo Request</h2>
        </div>
        <div style="padding: 24px; color: #0f172a; font-size: 14px; line-height: 1.6;">
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 8px 0; color: #64748b; width: 140px; font-weight: 600;">Name</td>
              <td style="padding: 8px 0; font-weight: 700;">${escapeHtml(cleanName)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Phone / Mobile</td>
              <td style="padding: 8px 0; font-weight: 700;">
                <a href="tel:${escapeHtml(countryCode + digitsOnly)}" style="color: #2648E7; text-decoration: none;">${escapeHtml(fullPhone)}</a>
              </td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Email</td>
              <td style="padding: 8px 0; font-weight: 700;">
                <a href="mailto:${escapeHtml(cleanEmail)}" style="color: #2648E7; text-decoration: none;">${escapeHtml(cleanEmail)}</a>
              </td>
            </tr>
            ${
              planInterest
                ? `<tr>
                    <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Plan Interest</td>
                    <td style="padding: 8px 0; font-weight: 600;">${escapeHtml(planInterest)}</td>
                  </tr>`
                : ""
            }
            <tr>
              <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Source</td>
              <td style="padding: 8px 0;">${escapeHtml(source)}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Submitted At</td>
              <td style="padding: 8px 0;">${escapeHtml(submittedAtIst)} IST</td>
            </tr>
          </table>
        </div>
        <div style="background: #f8fafc; padding: 14px 24px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0;">
          Reply directly to this email to contact ${escapeHtml(cleanName)} at ${escapeHtml(cleanEmail)}.
        </div>
      </div>
    `;

    const result = await dispatchEmail({
      to: targetEmail,
      replyTo: cleanEmail,
      subject: `New Demo Request: ${cleanName} (${fullPhone})`,
      html,
      fromName: "Apni Estate Demo Desk",
      emailType: "SYSTEM",
      referenceType: "DEMO_REQUEST",
      metadata: {
        name: cleanName,
        phone: fullPhone,
        visitorEmail: cleanEmail,
        source,
        planInterest: planInterest || null,
      },
    });

    if (result.status === "FAILED") {
      return serverError(result.error || "Unable to send demo request email right now. Please try again.");
    }

    return ok({ submitted: true }, "Demo request received! Our team will reach out shortly.");
  } catch (err: any) {
    console.error("[DemoRequest] Error:", err);
    return serverError(err?.message || "Failed to process demo request");
  }
}
