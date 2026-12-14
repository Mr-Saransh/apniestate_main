import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { syncCompanyTeamToHrm } from "@/modules/hrm/hrm-sync.service";

export const POST = withCrmAuth(async (_req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const summary = await syncCompanyTeamToHrm(auth.companyId);
    return ok(summary, "Existing team synced to HRM successfully");
  } catch (err: any) {
    console.error("HRM Sync error:", err);
    return serverError(err.message || "Failed to sync team members into HRM");
  }
});
