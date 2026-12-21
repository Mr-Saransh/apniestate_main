import { getCompanySubscription } from "@/modules/subscription/entitlement.service";
import { randomUUID } from "node:crypto";
import type { User, CompanyMembership, Company } from "@prisma/client";
import bcrypt from "bcryptjs";
import { Role } from "@/types";
import { prisma } from "@/lib/prisma";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "@/lib/jwt";
import { hashToken, consumeOtp } from "./token.util";
import type { LoginInput } from "./auth.schema";

export async function loginUser(input: LoginInput) {
  const cleanIdentifier = (input.identifier || "").trim();
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: { equals: cleanIdentifier, mode: "insensitive" } },
        { username: { equals: cleanIdentifier, mode: "insensitive" } }
      ]
    }
  });
  if (!user || !user.is_active) return null;

  if (input.otp) {
    if (!user.email || !await consumeOtp(user.email, "login", input.otp)) return null;
  } else if (input.password) {
    let valid = await bcrypt.compare(input.password, user.password_hash);
    if (!valid && input.password.trim() !== input.password) {
      valid = await bcrypt.compare(input.password.trim(), user.password_hash);
    }
    if (!valid && input.password.trimEnd() !== input.password) {
      valid = await bcrypt.compare(input.password.trimEnd(), user.password_hash);
    }
    if (!valid) return null;
  } else {
    return null;
  }

  // Fetch all ACTIVE memberships for this user
  const memberships = await prisma.companyMembership.findMany({
    where: { user_id: user.id, status: "ACTIVE" },
    include: { company: true }
  });

  const current = memberships.find(m => m.company_id === user.company_id) || memberships[0];
  if (!current && (user.company_id || user.role !== "BUILDER" ||
    await prisma.companyMembership.count({ where: { user_id: user.id } }))) return null;
  if (current && !current.roles.length) return null;
  if (current && current.company_id !== user.company_id) {
    user.company_id = current.company_id;
    await prisma.user.update({ where: { id: user.id }, data: { company_id: current.company_id } });
  }
  const activeRole = current && !current.roles.includes(user.role) ? current.roles[0] : user.role;
  const session = await issueSession(user, memberships, activeRole);
  // Track login session activity
  await prisma.activityLog.create({
    data: {
      user_id: user.id,
      company_id: user.company_id || null,
      entity_type: "CRM_SESSION",
      entity_id: user.id,
      action: "LOGIN",
      metadata: {
        login_at: new Date().toISOString(),
        user_name: user.name,
        role: activeRole,
      },
    },
  }).catch(() => {});

  if (user.company_id) {
    await prisma.companyMembership.updateMany({
      where: { user_id: user.id, company_id: user.company_id },
      data: { last_active_at: new Date() },
    }).catch(() => {});
  }

  return session;
}

type Membership = CompanyMembership & { company: Company };

export function crmRole(roles: Role[]): import('@/types').CrmRole | null {
  if (roles.includes("BUILDER") || roles.includes("ADMIN")) return "BUILDER";
  if (roles.includes("CRM_MANAGER")) return "CRM_MANAGER";
  if (roles.includes("TELECALLER") || roles.includes("SALES_EXECUTIVE")) return "TELECALLER";
  return null;
}

async function issueSession(user: User, memberships: Membership[], activeRole: Role,
  prior?: { id: string; hash: string }) {
  const sid = prior?.id || randomUUID();
  const allCompanyRoles = memberships.find(m => m.company_id === user.company_id)?.roles || [];
  const activeCrmRole = crmRole(allCompanyRoles);
  const canSwitchMode = Boolean(activeCrmRole) && allCompanyRoles.some(r =>
    ["BUILDER", "ADMIN", "PROJECT_MANAGER", "SITE_SUPERVISOR", "INVENTORY_MANAGER", "ACCOUNTANT", "WORKER"].includes(r));
  const effectiveSubscriptionStatus = await getEffectiveSubscriptionStatus({ ...user, role: activeRole });
  const accessToken = signAccessToken({ sid, sub: user.id, email: user.email || user.username || "",
    role: activeRole, crm_role: activeCrmRole, company_id: user.company_id });
  const refreshToken = signRefreshToken(user.id, sid);
  const data = { token_hash: hashToken(refreshToken), active_role: activeRole, company_id: user.company_id,
    expires_at: new Date(verifyRefreshToken(refreshToken)!.exp! * 1000) };
  if (prior) {
    const changed = await prisma.refreshToken.updateMany({
      where: { id: sid, user_id: user.id, token_hash: prior.hash, revoked: false,
        expires_at: { gt: new Date() }, active_role: activeRole, company_id: user.company_id, user: { is_active: true } },
      data,
    });
    if (changed.count !== 1) return null;
  } else {
    await prisma.refreshToken.create({ data: { ...data, id: sid, user_id: user.id } });
  }
  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email || user.username || "",
      role: activeRole as Role,
      crm_role: activeCrmRole,
      company_roles: allCompanyRoles,
      can_switch_mode: canSwitchMode,
      company_id: user.company_id,
      onboarded: user.onboarded,
      last_workspace_id: user.last_workspace_id,
      profile_completed: user.profile_completed,
      subscription_status: effectiveSubscriptionStatus,
      phone: user.phone,
      city: user.city,
      state: user.state,
    },
    memberships: memberships.map(m => ({
      id: m.id,
      user_id: m.user_id,
      company_id: m.company_id,
      roles: m.roles,
      status: m.status,
      last_active_at: m.last_active_at,
      company: {
        id: m.company.id,
        name: m.company.name,
      }
    })),
  };
}

export async function getEffectiveSubscriptionStatus(user: {
  id: string;
  role: string;
  company_id: string | null;
  subscription_status: any;
  email?: string | null;
  username?: string | null;
}): Promise<any> {
  if (!user.company_id) return "NONE";
  const subscription = await getCompanySubscription(user.company_id);
  return subscription?.status || "NONE";
}

export async function logoutUser(userId: string, tokenId?: string) {
  if (tokenId) {
    await prisma.refreshToken.updateMany({ where: { id: tokenId, user_id: userId }, data: { revoked: true } });
  } else {
    await prisma.refreshToken.updateMany({ where: { user_id: userId }, data: { revoked: true } });
  }

  const u = await prisma.user.findUnique({ where: { id: userId }, select: { company_id: true } });
  await prisma.activityLog.create({
    data: {
      user_id: userId,
      company_id: u?.company_id || null,
      entity_type: "CRM_SESSION",
      entity_id: userId,
      action: "LOGOUT",
      metadata: {
        logout_at: new Date().toISOString(),
      },
    },
  }).catch(() => {});
}

export async function refreshUserTokens(token: string) {
  const payload = verifyRefreshToken(token);
  if (!payload || !payload.sub) return null;

  const hash = hashToken(token);
  const session = await prisma.refreshToken.findFirst({
    where: { id: payload.sid, token_hash: hash, user_id: payload.sub, revoked: false,
      expires_at: { gt: new Date() }, user: { is_active: true } },
    include: { user: { include: { memberships: { where: { status: "ACTIVE" }, include: { company: true } } } } },
  });
  if (!session?.active_role || session.user.company_id !== session.company_id) return null;
  const { user, active_role } = session;
  if (!session.company_id && (user.memberships.length || user.role !== "BUILDER")) return null;
  if (session.company_id && !user.memberships.some(m => m.company_id === session.company_id &&
      m.roles.includes(active_role))) return null;
  return issueSession(user, user.memberships, active_role, { id: session.id, hash });
}

export async function signupUser(input: import("./auth.schema").SignupInput) {
  const cleanEmail = input.email.trim().toLowerCase();
  const existing = await prisma.user.findFirst({
    where: { email: { equals: cleanEmail, mode: "insensitive" } },
  });
  if (existing) {
    throw new Error("An account with this email already exists. Please sign in instead.");
  }

  if (!await consumeOtp(cleanEmail, "signup", input.otp)) throw new Error("Invalid or expired OTP");

  const passwordHash = await bcrypt.hash(input.password, 10);
  const name = cleanEmail.split("@")[0];

  // Create user only — NO company/workspace yet.
  // User must complete profile + subscribe before getting a workspace.
  const user = await prisma.user.create({
    data: {
      email: cleanEmail,
      password_hash: passwordHash,
      name,
      role: "BUILDER",
      onboarded: false,
      profile_completed: false,
      subscription_status: "NONE",
    },
  });

  return issueSession(user, [], "BUILDER");
}
