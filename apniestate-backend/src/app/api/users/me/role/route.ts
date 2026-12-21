import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, forbidden } from "@/lib/response";
import { signAccessToken } from "@/lib/jwt";
import { crmRole } from "@/modules/auth/auth.service";

export const PATCH = withAuth(async (req, user) => {
  const body = await req.json().catch(() => null);
  const company_id = body?.company_id ?? user.company_id;
  const role: import("@/types").Role = body?.role;
  if (typeof role !== "string" || typeof company_id !== "string") return forbidden();

  return prisma.$transaction(async tx => {
    const member = await tx.companyMembership.findFirst({
      where: { user_id: user.sub, company_id, status: "ACTIVE" },
    });
    if (!member?.roles.some(r => r === role)) return forbidden();
    const changed = await tx.refreshToken.updateMany({
      where: { id: user.sid, user_id: user.sub, revoked: false, company_id: user.company_id, active_role: user.role },
      data: { company_id, active_role: role },
    });
    if (!changed.count) return forbidden();
    const profile = await tx.user.update({
      where: { id: user.sub, is_active: true },
      data: { company_id, last_workspace_id: company_id },
      select: { id: true, name: true, email: true, company_id: true, onboarded: true, profile_completed: true },
    });
    const claims = { sub: user.sub, sid: user.sid, email: user.email, role, company_id, crm_role: crmRole(member.roles) };
    return ok({ user: { ...profile, role, crm_role: claims.crm_role, company_roles: member.roles },
      accessToken: signAccessToken(claims) });
  });
});
