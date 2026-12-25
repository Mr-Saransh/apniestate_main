import { withAdminAuth } from "@/middleware/admin.middleware";
import { terminateDeleteUser, terminateUserSchema } from "@/modules/subscription/admin-users.service";
import { ActionError } from "@/modules/subscription/platform.service";
import { ok, badRequest, serverError } from "@/lib/response";

export const POST = withAdminAuth(async (req, admin, ctx) => {
  const userId = (await ctx.params).id;
  if (!userId) return badRequest("User ID is required.");

  const parsed = terminateUserSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest("Enter a reason (at least 3 characters) and type DELETE to confirm termination.");
  }

  try {
    const result = await terminateDeleteUser(userId, admin.username, parsed.data);
    return ok(result, "User permanently terminated and deleted.");
  } catch (error) {
    if (error instanceof ActionError) return badRequest(error.message);
    console.error("Admin terminate user error:", error);
    return serverError("Unable to delete user account.");
  }
});
