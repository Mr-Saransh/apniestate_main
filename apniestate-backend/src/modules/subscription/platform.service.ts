import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { effectivePlan, invalidateEntitlementsCache } from "./entitlement.service";
import type { Subscription, Prisma } from "@prisma/client";

const day = 86400000;
const order = [{ created_at: "desc" as const }, { id: "desc" as const }];
export const change = z.object({
  action: z.enum(["EXTEND", "REACTIVATE", "SET_EXPIRY", "TERMINATE", "ENABLE_ACCOUNT", "DISABLE_ACCOUNT", "APPROVE", "REJECT"]),
  reason: z.string().trim().min(3).max(400),
  request_id: z.string().uuid(),
  days: z.number().int().min(1).max(365).optional(),
  date: z.string().date().optional(),
  user_id: z.string().min(1).optional(),
  subscription_id: z.string().min(1).optional(),
  version: z.string().datetime().optional(),
}).strict().refine(
  (x) => (x.action === "SET_EXPIRY" ? !!x.date : ["EXTEND", "REACTIVATE"].includes(x.action) ? !!x.days : true)
);
export const userTrialChange = z.object({
  action: z.enum(["EXTEND", "GRANT", "SET_EXPIRY", "TERMINATE"]),
  reason: z.string().trim().min(3).max(400),
  request_id: z.string().uuid(),
  days: z.number().int().min(1).max(365).optional(),
  date: z.string().date().optional(),
}).strict().refine(
  (x) => (x.action === "SET_EXPIRY" ? !!x.date : ["EXTEND", "GRANT"].includes(x.action) ? !!x.days : true),
  { message: "Provide valid extension days (1-365) or an expiry date." }
);
type Change = z.infer<typeof change>;
type UserTrialChange = z.infer<typeof userTrialChange>;
export class ActionError extends Error {}
const fail = (message: string): never => { throw new ActionError(message); };
const trial = (s: Subscription) =>
  !s.is_demo &&
  !s.payment_id &&
  !s.razorpay_order_id &&
  !s.price &&
  !s.amount &&
  (s.type === "TRIAL" ||
    (!s.type && ["TRIAL_ACTIVE", "TRIAL_EXPIRED", "PENDING_TRIAL", "EXPIRED"].includes(s.status)));
const owners: Prisma.CompanyMembershipWhereInput = { status: "ACTIVE", roles: { has: "BUILDER" } };
export async function companies(search:string,page:number){
  const query={contains:search,mode:"insensitive" as const};
  const rows=await prisma.company.findMany({
    where:search?{OR:[{name:query},{memberships:{some:{...owners,user:{email:query}}}},
      {users:{some:{role:"BUILDER",email:query}}}]}:{},
    orderBy:[{created_at:"desc"},{id:"desc"}],skip:page*20,take:21,
    select:{id:true,name:true,memberships:{where:owners,select:{user:{select:{id:true,email:true,platform_controlled:true,is_active:true}}}},
      users:{where:{role:"BUILDER"},select:{email:true},take:1},
      subscriptions:{orderBy:order,take:1}}
  });
  return {more:rows.length>20,items:rows.slice(0,20).map(c=>{
    const raw=c.subscriptions[0];
    const s=raw&&effectivePlan(raw);
    const members=c.memberships.map(m=>m.user);
    return {id:c.id,name:c.name,emails:Array.from(new Set([...members.map(m=>m.email),...c.users.map(u=>u.email)].filter(Boolean))),
      controlled:members.filter(m=>m.platform_controlled),
      status:s?.status||"NONE",demo:s?.is_demo||false,plan:s?.plan,trial:!!s&&trial(s),
      subscription_id:s?.id,version:s?.updated_at,start:s?.start_date,expiry:s?.end_date,
      remaining:s?.is_active?Math.max(0,Math.ceil((+s.end_date-Date.now())/day)):0};
  })};
}

function computeTrialEnd(
  action: "APPROVE" | "REJECT" | "EXTEND" | "REACTIVATE" | "GRANT" | "SET_EXPIRY" | "TERMINATE",
  now: Date,
  currentEnd: Date | null,
  isCurrentActive: boolean,
  days?: number,
  date?: string
): Date {
  const end =
    action === "TERMINATE" || action === "REJECT"
      ? now
      : action === "SET_EXPIRY"
        ? new Date(date + "T23:59:59.999+05:30")
        : new Date((isCurrentActive && currentEnd ? +currentEnd : +now) + (action === "APPROVE" ? 15 : days!) * day);
  if (!Number.isFinite(+end)) fail("Invalid expiry date.");
  return end;
}

export async function modify(company_id: string, actor: string, input: Change) {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id=${company_id} FOR UPDATE`;
    const operation_key = "panel/" + input.request_id;
    const previous = await tx.platformAction.findUnique({ where: { operation_key } });
    if (previous) {
      if (previous.company_id !== company_id || previous.action !== input.action || previous.actor !== actor) {
        fail("Request already used.");
      }
      return previous;
    }
    const now = new Date();
    const { reason, action } = input;
    const audit = { company_id, actor, reason, action, operation_key, created_at: now };
    if (action === "ENABLE_ACCOUNT" || action === "DISABLE_ACCOUNT") {
      if (!input.user_id) fail("Choose a managed account.");
      const user = await tx.user.findFirst({
        where: { id: input.user_id!, platform_controlled: true, memberships: { some: { ...owners, company_id } } },
      });
      if (!user) throw new ActionError("No managed account in this company.");
      const enabled = action === "ENABLE_ACCOUNT";
      if (user.is_active === enabled) fail("Account already in this state.");
      await tx.user.update({ where: { id: user.id, platform_controlled: true, is_active: !enabled }, data: { is_active: enabled } });
      await tx.refreshToken.updateMany({ where: { user_id: user.id, revoked: false }, data: { revoked: true } });
      return tx.platformAction.create({
        data: {
          ...audit,
          user_id: user.id,
          previous_status: user.is_active ? "ENABLED" : "DISABLED",
          new_status: enabled ? "ENABLED" : "DISABLED",
        },
      });
    }
    const rows = await tx.subscription.findMany({ where: { company_id }, orderBy: order });
    const s = rows[0];
    if (!s || !trial(s) || rows.some((row) => !trial(row) && effectivePlan(row).is_active)) {
      throw new ActionError("Only trial subscriptions can be changed.");
    }
    if (input.subscription_id !== s.id || input.version !== s.updated_at.toISOString()) {
      fail("Plan changed. Refresh before trying again.");
    }
    const old = effectivePlan(s);
    const pending = action === "APPROVE" || action === "REJECT";
    if (pending !== (s.status === "PENDING_TRIAL")) fail("Only pending trials can be approved or rejected.");
    if (pending && (!s.user_id || !(await tx.companyMembership.count({ where: { company_id, user_id: s.user_id, ...owners, user: { is_active: true } } })))) {
      fail("Confirm the registered builder membership first.");
    }
    if (action === "REACTIVATE" && old.is_active) fail("Trial is already active.");
    if (action === "TERMINATE" && !old.is_active) fail("Trial is already inactive.");
    const end = computeTrialEnd(action, now, old.end_date, old.is_active, input.days, input.date);
    const status = +end > +now ? "TRIAL_ACTIVE" : "TRIAL_EXPIRED";
    await tx.subscription.update({
      where: { id: s.id, company_id, updated_at: s.updated_at },
      data: {
        status,
        end_date: end,
        expires_at: end,
        ...(action === "APPROVE" ? { start_date: now, starts_at: now } : {}),
      },
    });
    await tx.user.updateMany({ where: { company_id }, data: { subscription_status: status } });
    if (action === "APPROVE" && s.user_id) {
      await tx.user.updateMany({ where: { id: s.user_id, company_id }, data: { onboarded: true } });
    }
    return tx.platformAction.create({
      data: {
        ...audit,
        subscription_id: s.id,
        user_id: s.user_id,
        previous_expiry: old.end_date,
        new_expiry: end,
        previous_status: old.status,
        new_status: status,
      },
    });
  }, { timeout: 15000 });
  invalidateEntitlementsCache(company_id);
  return result;
}

export async function extendUserTrial(user_id: string, actor: string, input: UserTrialChange) {
  const result = await prisma.$transaction(async (tx) => {
    const operation_key = "panel/" + input.request_id;
    const previous = await tx.platformAction.findUnique({ where: { operation_key } });
    if (previous) {
      if (previous.user_id !== user_id || previous.action !== input.action || previous.actor !== actor) {
        fail("Request already used.");
      }
      return {
        company_id: previous.company_id,
        subscription_id: previous.subscription_id,
        status: previous.new_status,
        expiry: previous.new_expiry,
        action_log: previous,
      };
    }

    const user = await tx.user.findUnique({
      where: { id: user_id },
      select: {
        id: true,
        name: true,
        role: true,
        is_active: true,
        company_id: true,
        memberships: { where: { status: "ACTIVE" }, select: { company_id: true, roles: true } },
      },
    });
    if (!user) throw new ActionError("User not found.");
    if (!user.is_active) throw new ActionError("Cannot modify trial for a deactivated account.");

    const builderMembership = user.memberships.find((m) => m.roles.includes("BUILDER"));
    let company_id = user.company_id || builderMembership?.company_id || user.memberships[0]?.company_id || null;
    if (!company_id) {
      if (user.role !== "BUILDER") fail("This user is not attached to a builder workspace.");
      const company = await tx.company.create({ data: { name: `${user.name}'s Workspace` } });
      company_id = company.id;
      await tx.user.update({ where: { id: user.id }, data: { company_id } });
      await tx.companyMembership.create({ data: { user_id: user.id, company_id, roles: ["BUILDER"], status: "ACTIVE" } });
    }

    await tx.$queryRaw`SELECT id FROM companies WHERE id=${company_id} FOR UPDATE`;
    const rows = await tx.subscription.findMany({ where: { company_id }, orderBy: order });
    if (rows.some((row) => !trial(row) && effectivePlan(row).is_active)) {
      fail("This user currently has an active paid or demo plan. Trial extension only applies to trial or inactive accounts.");
    }

    const now = new Date();
    const { reason, action } = input;
    const latest = rows[0];
    const hasTrialRow = !!latest && trial(latest);
    const oldLatest = latest ? effectivePlan(latest) : null;

    if (action === "TERMINATE" && (!hasTrialRow || !oldLatest?.is_active)) {
      fail("No active trial to terminate.");
    }

    const end = computeTrialEnd(
      action,
      now,
      hasTrialRow && oldLatest ? oldLatest.end_date : null,
      hasTrialRow && !!oldLatest?.is_active,
      input.days,
      input.date
    );
    const status = +end > +now ? "TRIAL_ACTIVE" : "TRIAL_EXPIRED";

    let subscriptionId: string;
    if (hasTrialRow && latest) {
      await tx.subscription.update({
        where: { id: latest.id, company_id },
        data: {
          status,
          end_date: end,
          expires_at: end,
          approved_by: actor,
          ...(latest.status === "PENDING_TRIAL" ? { start_date: now, starts_at: now } : {}),
        },
      });
      subscriptionId = latest.id;
    } else {
      const created = await tx.subscription.create({
        data: {
          company_id,
          user_id: user.id,
          type: "TRIAL",
          plan: "ENTERPRISE",
          duration_months: 1,
          start_date: now,
          starts_at: now,
          end_date: end,
          expires_at: end,
          status,
          price: 0,
          currency: "INR",
          is_demo: false,
          approved_by: actor,
        },
      });
      subscriptionId = created.id;
    }

    await tx.user.updateMany({ where: { company_id }, data: { subscription_status: status } });
    if (status === "TRIAL_ACTIVE") {
      await tx.user.update({ where: { id: user.id }, data: { onboarded: true } });
    }

    const action_log = await tx.platformAction.create({
      data: {
        company_id,
        subscription_id: subscriptionId,
        user_id: user.id,
        action,
        actor,
        reason,
        operation_key,
        previous_expiry: oldLatest?.end_date ?? null,
        new_expiry: end,
        previous_status: oldLatest?.status ?? "NONE",
        new_status: status,
        created_at: now,
      },
    });

    return {
      company_id,
      subscription_id: subscriptionId,
      status,
      expiry: end,
      remaining: status === "TRIAL_ACTIVE" ? Math.max(0, Math.ceil((+end - +now) / day)) : 0,
      action_log,
    };
  }, { timeout: 15000 });

  if (result.company_id) {
    invalidateEntitlementsCache(result.company_id);
  }
  return result;
}

export async function pendingTrial(user_id: string, action: "APPROVE" | "REJECT", actor: string, reason: string) {
  const row = await prisma.subscription.findFirst({ where: { user_id, status: "PENDING_TRIAL" }, orderBy: order });
  if (!row?.company_id) throw new ActionError("No pending trial for this builder.");
  return modify(row.company_id, actor, {
    action,
    reason,
    subscription_id: row.id,
    version: row.updated_at.toISOString(),
    request_id: randomUUID(),
  });
}
