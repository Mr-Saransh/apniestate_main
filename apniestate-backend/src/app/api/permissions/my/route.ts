import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { getRolePermissions, getAllPermissions } from "@/modules/permissions/permissions.service";
import { isWorkspaceAdminRole } from "@/middleware/policy";
import { ok } from "@/lib/response";

export const GET = withAuth(async (_req, user) => {
  if (user.role === "ADMIN") {
    const all = await getAllPermissions();
    const permissionsList = all.map((p) => `${p.module}.${p.action}`);
    return ok({
      role: user.role,
      permissions: permissionsList,
      isAdmin: true,
    });
  }

  const perms = await getRolePermissions(user.role);
  const rawPermissions = perms.map(p => p.permission.module + "." + p.permission.action);
  const permissionsList = (isWorkspaceAdminRole(user.role)
    ? rawPermissions
    : rawPermissions.filter((p) => !["projects.create", "projects.update", "projects.delete"].includes(p))
  ).filter((p) => !(user.role === "SITE_SUPERVISOR" && p === "reports.read"));
  // Shared workspaces combine multiple modules. Keep the entry point visible
  // when a role can use one of its tabs. Writes have their own API policy.
  if (permissionsList.some(p => ["inventory.read","material-requests.read","vendors.read"].includes(p)))
    permissionsList.push("materials.read");
  if (user.role === "ACCOUNTANT" && permissionsList.includes("finance.read"))
    permissionsList.push("projects.read", "documents.read");
  if (user.role === "INVENTORY_MANAGER" && permissionsList.includes("inventory.read"))
    permissionsList.push("projects.read");
  return ok({
    role: user.role,
    permissions: permissionsList,
    isAdmin: isWorkspaceAdminRole(user.role),
  });
});
