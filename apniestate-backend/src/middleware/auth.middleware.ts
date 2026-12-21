import { NextRequest } from "next/server";
import { verifyAccessToken } from "@/lib/jwt";
import { unauthorized, forbidden } from "@/lib/response";
import { prisma } from "@/lib/prisma";
import type { JWTPayload } from "@/types";
import { getRolePermissions } from "@/modules/permissions/permissions.service";
import { canAccessCRM, getCompanySubscription } from "@/modules/subscription/entitlement.service";
import { Role } from "@prisma/client";
import { inWorkspace, AccessDenied } from "@/lib/tenant";
import { crmRole } from "@/modules/auth/auth.service";
import { apiAccess } from "./policy";
import { serverError, notFound, conflict } from "@/lib/response";

// Existing mutation handlers call this hook. Session checks are now uncached.
export function invalidateAuthUserCache(_userId?: string) {}

type RouteHandler = (req: NextRequest, user: JWTPayload, context?: any) => Promise<Response>;

export function withAuth(handler: RouteHandler) {
  return async (req: NextRequest, context?: any): Promise<Response> => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.get("authorization") || "")?.[1];
    const claims = token && verifyAccessToken(token);
    if (!claims || !claims.sid) return unauthorized();
    try {
      const session = await prisma.refreshToken.findFirst({
        where: { id: claims.sid, user_id: claims.sub, revoked: false, expires_at: { gt: new Date() } },
        select: { active_role: true, company_id: true, user: { select: {
          email: true, is_active: true, company_id: true, role: true,
          memberships: { select: { company_id: true, status: true, roles: true } },
        } } },
      });
      if (!session?.user.is_active || !session.active_role || session.active_role !== claims.role ||
          session.company_id !== claims.company_id || session.company_id !== session.user.company_id) return unauthorized();
      const { user, company_id, active_role: role } = session;
      const path = new URL(req.url).pathname.replace(/^\/api\//, "").replace(/\/+$/, "");
      const member = user.memberships.find(m => m.company_id === company_id && m.status === "ACTIVE");
      if (company_id ? !member?.roles.includes(role) :
          ((user.memberships.length && !["auth/logout","auth/switch-workspace","users/me/role"].includes(path)) || role !== "BUILDER" || user.role !== "BUILDER")) return unauthorized();
      const actor = { sub: claims.sub, sid: claims.sid, email: user.email || "", role, company_id,
        crm_role: crmRole(member?.roles || []) };
      const access = await apiAccess(path, req.method, actor, member?.roles || []);
      if (!access) return forbidden();
      if (access !== "account" && !path.startsWith("subscription/")) {
        const sub = await getCompanySubscription(company_id!);
        if (!sub?.is_active) return Response.json({ success: false,
          error: { code: "SUBSCRIPTION_REQUIRED", message: "An active organization subscription is required." }
        }, { status: 402, headers: { "Cache-Control": "private, no-store" } });
      }
      const run = () => handler(req, actor, context);
      const response = await (access === "account" ? run() : inWorkspace(actor, run));
      if (process.env.NODE_ENV === "production") {
        if (response.status >= 500) return serverError();
        if (response.status >= 400 && /prisma|invocation|password_hash|postgres(ql)?:|database_url/i.test(await response.clone().text()))
          return serverError();
      }
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch (err: any) {
      if (err instanceof AccessDenied) return forbidden();
      if (err?.code === "P2025") return notFound();
      if (err?.code === "P2002") return conflict("Record already exists");
      if (process.env.NODE_ENV === "test") throw err;
      return serverError();
    }
  };
}

export function withPermission(requiredPermission: string, handler: RouteHandler) {
  return withAuth(async (req, user, context) => {
    if (user.role === "ADMIN") {
      return handler(req, user, context);
    }

    const perms = await getRolePermissions(user.role as Role);
    const hasPerm = perms.some((p) => `${p.permission.module}.${p.permission.action}` === requiredPermission);

    if (!hasPerm) {
      return forbidden("You do not have permission to perform this action.");
    }

    return handler(req, user, context);
  });
}

/**
 * Middleware wrapper enforcing CRM entitlement check (Enterprise Plan / Active Trial required).
 */
export function withCrmAuth(handler: RouteHandler) {
  return withAuth(async (req, user, context) => {
    const crmAccess = await canAccessCRM(user.company_id, user.sub);
    if (!crmAccess.allowed) {
      return forbidden(
        crmAccess.reason || "CRM is available exclusively on the Enterprise Plan. Upgrade your subscription to access CRM features."
      );
    }

    return handler(req, user, context);
  });
}
