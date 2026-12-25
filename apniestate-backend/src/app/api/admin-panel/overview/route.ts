import { withAdminAuth } from "@/middleware/admin.middleware";
import { getAdminOverview } from "@/modules/subscription/admin-users.service";
import { ok, serverError } from "@/lib/response";

export const GET = withAdminAuth(async () => {
  try {
    return ok(await getAdminOverview());
  } catch (err: any) {
    console.error("Admin overview fetch error:", err);
    return serverError(err?.message || "Failed to load admin overview");
  }
});
