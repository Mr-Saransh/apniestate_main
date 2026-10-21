import { NextRequest } from "next/server";
import { withCrmAuth } from "@/middleware/auth.middleware";
import { ok, serverError } from "@/lib/response";
import { checkHrmAccess } from "@/modules/hrm/hrm-auth";
import { getHrmStats } from "@/modules/hrm/hrm.service";

// GET /api/crm/hrm/stats — Summary metrics for HRM dashboard cards
export const GET = withCrmAuth(async (req: NextRequest, user) => {
  try {
    const auth = await checkHrmAccess(user);
    if (!auth.ok) return auth.error;

    const stats = await getHrmStats(auth.companyId);
    return ok(stats);
  } catch (err: any) {
    console.error("HRM Stats GET error:", err);
    return serverError(err.message || "Failed to fetch HRM stats");
  }
});
