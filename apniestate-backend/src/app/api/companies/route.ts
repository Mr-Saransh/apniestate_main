import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";

export const GET = withAuth(async (req: NextRequest, user) => {
  const memberships = await prisma.companyMembership.findMany({
    where: { user_id: user.sub, status: "ACTIVE" },
    select: { company: { select: { id: true, name: true, created_at: true } }, roles: true },
  });
  return ok(memberships.map(m => ({ ...m.company, roles: m.roles })));
});
