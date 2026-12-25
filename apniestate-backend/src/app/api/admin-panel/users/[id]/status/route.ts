import { withAdminAuth } from "@/middleware/admin.middleware";
import { toggleUserActive, userStatusSchema } from "@/modules/subscription/admin-users.service";
import { ActionError } from "@/modules/subscription/platform.service";
import { ok, badRequest, serverError } from "@/lib/response";

export const POST = withAdminAuth(async (req, admin, ctx) => {
  const userId = (await ctx.params).id;
  if (!userId) return badRequest("User ID is required.");

  const parsed = userStatusSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest("Enter a valid reason (at least 3 characters) and account state.");
  }

  try {
    const result = await toggleUserActive(userId, parsed.data.active, admin.username, parsed.data.reason, parsed.data.request_id);
    return ok(result, parsed.data.active ? "Account reactivated." : "Account deactivated.");
  } catch (error) {
    if (error instanceof ActionError) return badRequest(error.message);
    console.error("Admin user status error:", error);
    return serverError("Unable to update account status.");
  }
});
