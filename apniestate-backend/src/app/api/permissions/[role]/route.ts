import { withAdminAuth } from "@/middleware/admin.middleware";
import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { getRolePermissions, updateRolePermissions, hasRestrictedProjectPermissions } from "@/modules/permissions/permissions.service";
import { isWorkspaceAdminRole } from "@/middleware/policy";
import { ok, forbidden, badRequest } from "@/lib/response";
import { Role } from "@prisma/client";

type Ctx = { params: Promise<{ role: string }> };

export const GET = withAuth(async (_req: NextRequest, user: any, context?: Ctx) => {
  const { role } = await context!.params;
  const upperRole = role.toUpperCase();
  if (!(upperRole in Role)) {
    return badRequest("Invalid role name");
  }
  const perms = await getRolePermissions(upperRole as Role);
  return ok(perms);
});

export const POST = withAdminAuth(async (req: NextRequest, user: any, context?: Ctx) => {
  const { role } = await context!.params;
  const upperRole = role.toUpperCase();
  if (!(upperRole in Role)) {
    return badRequest("Invalid role name");
  }
  
  const body = await req.json();
  if (!body.permission_ids || !Array.isArray(body.permission_ids)) {
    return badRequest("permission_ids must be an array of string IDs");
  }

  if (!isWorkspaceAdminRole(upperRole) && await hasRestrictedProjectPermissions(body.permission_ids)) {
    return forbidden("Only Admin or Builder roles can be granted project creation or management permissions.");
  }

  const updated = await updateRolePermissions(upperRole as Role, body.permission_ids);
  return ok(updated, `Permissions updated for role ${upperRole}`);
});
