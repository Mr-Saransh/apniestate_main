import { NextRequest } from "next/server";
import { ok, unauthorized, serverError } from "@/lib/response";
import { runWeeklyBuilderReportsBatch } from "@/modules/reports/weekly-builder-report.service";

function isAuthorizedCronRequest(req: NextRequest): boolean {
  const configuredSecret = (process.env.CRON_SECRET || "").trim();
  if (!configuredSecret) {
    return false;
  }
  const authHeader = req.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const altHeader = (req.headers.get("x-cron-secret") || "").trim();

  return bearer === configuredSecret || altHeader === configuredSecret;
}

async function handleCron(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) {
    return unauthorized("Invalid or missing cron authorization secret.");
  }

  try {
    const result = await runWeeklyBuilderReportsBatch();
    return ok(result, "Weekly builder reports batch completed");
  } catch (err: any) {
    console.error("Cron weekly reports error:", err);
    return serverError(err?.message || "Weekly reports cron execution failed");
  }
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}
