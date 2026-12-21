import { withAuth } from "@/middleware/auth.middleware";
import { created, badRequest, conflict } from "@/lib/response";
import { createUser } from "@/modules/users/users.service";
import { CreateUserSchema } from "@/modules/users/users.schema";

export const POST = withAuth(async (req, user) => {
  const body = await req.json();
  const input = CreateUserSchema.safeParse({ ...body, email: body.email || undefined,
    username: body.username || undefined, phone: body.phone || undefined });
  if (!input.success || !input.data.role) return badRequest("Invalid member details");
  const result = await createUser(input.data, user.company_id, user.sub);
  if (!result) return conflict("Account already exists. Use an invitation instead.");
  return created({ ...result, roles: [...new Set([result.role, result.crm_role].filter(Boolean))] });
});
