import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, forbidden, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { getHrmSettings, updateHrmSettings } from "@/modules/hrm/hrm-sync.service";

export const GET = withCrmAuth(async (_req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const settings = await getHrmSettings(auth.companyId);
    return ok(settings);
  } catch (err: any) {
    console.error("HRM Settings GET error:", err);
    return serverError(err.message || "Failed to load HRM settings");
  }
});

export const PUT = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    if (auth.crmCtx?.crmRole !== "BUILDER" && !auth.isHr) {
      return forbidden("Only Builders or HR administrators can update HRM organization settings.");
    }

    const body = await req.json();
    const updated = await updateHrmSettings(auth.companyId, body);
    return ok(updated, "HRM organization settings updated");
  } catch (err: any) {
    console.error("HRM Settings PUT error:", err);
    return serverError(err.message || "Failed to update HRM settings");
  }
});
