import { withAdminAuth } from "@/middleware/admin.middleware";
import { extendUserTrial, userTrialChange, ActionError } from "@/modules/subscription/platform.service";
import { ok, badRequest, serverError } from "@/lib/response";

export const POST = withAdminAuth(async (req, admin, ctx) => {
  const userId = (await ctx.params).id;
  if (!userId) return badRequest("User ID is required.");

  const parsed = userTrialChange.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message || "Enter a valid reason and trial duration or date.");
  }

  try {
    const result = await extendUserTrial(userId, admin.username, parsed.data);
    return ok(result, "User trial updated successfully");
  } catch (error) {
    if (error instanceof ActionError) {
      return badRequest(error.message);
    }
    console.error("Admin extend user trial error:", error);
    return serverError("Unable to update user trial.");
  }
});
