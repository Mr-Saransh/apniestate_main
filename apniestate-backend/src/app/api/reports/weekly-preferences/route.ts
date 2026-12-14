import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { getCompanySettingJson } from "@/lib/company-settings";
import { ok, forbidden, serverError } from "@/lib/response";
import { resolveUserCompanyId } from "@/modules/finance/expense-auth";
import {
  buildBuilderWeeklyReportSnapshot,
  getBuilderWeeklyPreferences,
  updateBuilderWeeklyPreferences,
} from "@/modules/reports/weekly-builder-report.service";

export const GET = withAuth(async (_req: NextRequest, user) => {
  if (user.role !== "BUILDER") {
    return forbidden("Only active Builder accounts can manage automated weekly reports.");
  }

  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return forbidden("Organization workspace required.");

  try {
    const [prefs, excludedEmails, dbUser, logs, preview] = await Promise.all([
      getBuilderWeeklyPreferences(companyId),
      getCompanySettingJson<string[]>(companyId, "EXCLUDED_EMAILS", []),
      prisma.user.findUnique({ where: { id: user.sub }, select: { name: true, email: true } }),
      prisma.emailDeliveryLog.findMany({
        where: { company_id: companyId, email_type: "WEEKLY_BUILDER_REPORT" },
        orderBy: { created_at: "desc" },
        take: 15,
      }),
      buildBuilderWeeklyReportSnapshot(companyId, "Builder").catch(() => null),
    ]);

    return ok({
      preferences: prefs,
      excluded_emails: Array.isArray(excludedEmails) ? excludedEmails : [],
      central_exclusions: ["admin@gmail.com"],
      recipient_email: dbUser?.email || null,
      logs,
      preview,
    });
  } catch (err: any) {
    console.error("Weekly report prefs GET error:", err);
    return serverError(err?.message || "Failed to load weekly report settings");
  }
});

export const PUT = withAuth(async (req: NextRequest, user) => {
  if (user.role !== "BUILDER") {
    return forbidden("Only active Builder accounts can modify automated weekly report settings.");
  }

  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return forbidden("Organization workspace required.");

  try {
    const body = await req.json();
    const updated = await updateBuilderWeeklyPreferences(companyId, {
      enabled: body.enabled,
      excluded_emails: body.excluded_emails,
    });

    return ok(updated, "Weekly report settings updated");
  } catch (err: any) {
    console.error("Weekly report prefs PUT error:", err);
    return serverError(err?.message || "Failed to save weekly report settings");
  }
});
