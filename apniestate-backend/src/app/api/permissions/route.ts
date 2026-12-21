import { withAdminAuth } from "@/middleware/admin.middleware";
import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { getAllPermissions, seedPermissions } from "@/modules/permissions/permissions.service";
import { ok, forbidden } from "@/lib/response";

export const GET = withAuth(async (req, user) => {
  const perms = await getAllPermissions();
  return ok(perms);
});

export const POST = withAdminAuth(async (req, user) => {
  await seedPermissions();
  return ok(null, "Permissions seeded successfully");
});
