import { NextRequest } from "next/server";
import { withPermission } from "@/middleware/permission.middleware";
import { validateBody } from "@/middleware/validate.middleware";
import { UpdateUserSchema } from "@/modules/users/users.schema";
import { getUserById, updateUser, deleteUser } from "@/modules/users/users.service";
import { ok, noContent, notFound, forbidden, serverError } from "@/lib/response";
import { invalidateAuthUserCache } from "@/middleware/auth.middleware";
import { invalidateCrmContextCache } from "@/modules/crm/crm-permissions";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withPermission("users", "read")(async (_req: NextRequest, user, ctx?: Ctx) => {
  const { id } = await ctx!.params;
  const dbUser = await getUserById(id, user.company_id);
  if (!dbUser) return notFound("User");
  return ok(dbUser);
});

export const PATCH = withPermission("users", "update")(async (req: NextRequest, user, ctx?: Ctx) => {
  const { id } = await ctx!.params;
  const parsed = await validateBody(req, UpdateUserSchema);
  if ("error" in parsed) return parsed.error;

  if (id === user.sub && (parsed.data.role || parsed.data.crm_role !== undefined)) return forbidden();
  if (parsed.data.password !== undefined && user.role !== "BUILDER" && user.role !== "ADMIN") {
    return forbidden("Only Builders / Admins can change user passwords.");
  }

  const dbUser = await updateUser(id, parsed.data, user.company_id);
  if (!dbUser) return notFound("User");
  invalidateAuthUserCache(id);
  invalidateCrmContextCache(id, user.company_id || undefined);
  return ok(dbUser, "User updated");
});

export const DELETE = withPermission("users", "delete")(async (_req: NextRequest, user, ctx?: Ctx) => {
  const { id } = await ctx!.params;
  if (id === user.sub) return forbidden();
  const success = await deleteUser(id, user.company_id);
  if (!success) return notFound("User");
  invalidateAuthUserCache(id);
  invalidateCrmContextCache(id, user.company_id || undefined);
  return noContent();
});
