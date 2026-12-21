import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/jwt";
import type {
  CreateOrderInput,
  PaySubscriptionInput,
  RenewSubscriptionInput,
  SelectPlanInput,
} from "./subscription.schema";
import {
  COMMERCIAL_PLANS, resolvePlanKey, effectivePlan,
  calculateSubscriptionPrice,
  getCompanyEntitlements,
  getCompanySubscription,
  type CommercialPlanId,
} from "./entitlement.service";

// ─── Razorpay Config ─────────────────────────────────────



// ─── Create Razorpay Order ────────────────────────────────

import type { JWTPayload } from "@/types";

function paymentKeys() {
  const id = process.env.RAZORPAY_KEY_ID;
  const key = process.env.RAZORPAY_KEY_SECRET;
  if (!id || !key || (process.env.VERCEL_ENV === "production" && !id.startsWith("rzp_live_")))
    throw new Error("Payment service is not configured");
  return { id, key };
}

async function provider(resource: string, body?: unknown) {
  const { id, key } = paymentKeys();
  const res = await fetch("https://api.razorpay.com/v1/" + resource, {
    method: body ? "POST" : "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(id + ":" + key).toString("base64") },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error("Payment provider unavailable");
  return res.json();
}

export async function createRazorpayOrder(actor: JWTPayload, params: CreateOrderInput) {
  if (!Object.prototype.hasOwnProperty.call(COMMERCIAL_PLANS, params.plan_id)) throw new Error("Invalid plan");
  const plan = resolvePlanKey(params.plan_id);
  const months = params.duration_months;
  const company_id = actor.company_id || null;
  const renewal = !!params.is_renewal;
  if (renewal && (!company_id || !await prisma.subscription.count({where:{
    company_id, is_demo:false, OR:[{type:"PAID"},{payment_id:{not:null}},{type:null,price:{gt:0}}]
  }}))) throw new Error("An initial purchase is required");
  const amount = calculateSubscriptionPrice(plan, months, {isRenewal:renewal}) * 100;
  const order = await provider("orders", {
    amount, currency:"INR", receipt:crypto.randomUUID(),
    notes:{plan,duration_months:String(months),renewal:String(renewal),organization:company_id || "new", account:actor.sub},
  });
  if (!/^order_[a-zA-Z0-9]+$/.test(order.id) || order.amount !== amount || order.currency !== "INR")
    throw new Error("Unexpected payment order");
  await prisma.billingOrder.create({data:{id:order.id, company_id, user_id:actor.sub, renewal,
    plan, duration_months:months, amount_paise:amount, currency:"INR"}});
  return { id:order.id, amount, currency:"INR", plan_id:plan, duration_months:months, is_renewal:renewal, key_id:paymentKeys().id };
}

export async function settleOrder(actor: JWTPayload, input: PaySubscriptionInput, renewal: boolean) {
  const {razorpay_order_id:id, razorpay_payment_id:payment, razorpay_signature:signature} = input;
  const failed = () => new Error("Payment signature or order verification failed");
  if (!/^pay_[a-zA-Z0-9]+$/.test(payment) || !/^[a-f0-9]{64}$/i.test(signature)) throw failed();
  const order = await prisma.billingOrder.findUnique({where:{id}});
  if (!order || order.user_id !== actor.sub || order.company_id !== (actor.company_id || null) ||
      order.plan !== resolvePlanKey(input.plan_id) || order.duration_months !== input.duration_months ||
      order.renewal !== renewal || (input.is_renewal !== undefined && input.is_renewal !== renewal) ||
      order.currency !== "INR") throw failed();
  const digest = crypto.createHmac("sha256",paymentKeys().key).update(order.id+"|"+payment).digest();
  if (!crypto.timingSafeEqual(digest,Buffer.from(signature,"hex"))) throw failed();

  if (!order.subscription_id) {
    const [paid, remote] = await Promise.all([provider("payments/"+payment),provider("orders/"+order.id)]);
    const notes = remote.notes;
    if (paid.id !== payment || paid.order_id !== order.id || paid.status !== "captured" || !paid.captured ||
      paid.amount !== order.amount_paise || paid.currency !== order.currency || paid.amount_refunded > 0 ||
      remote.id !== order.id || remote.status !== "paid" || remote.amount !== order.amount_paise ||
      remote.amount_paid !== order.amount_paise || remote.currency !== order.currency ||
      notes?.plan !== order.plan || String(notes.duration_months) !== String(order.duration_months) ||
      notes.organization !== (order.company_id || "new") || notes.account !== actor.sub ||
      String(notes.renewal) !== String(renewal)) throw failed();
  }
  return prisma.$transaction(async tx => {
    const claimed = await tx.billingOrder.updateMany({
      where:{id,payment_id:null,subscription_id:null}, data:{payment_id:payment},
    });
    let company_id = order.company_id;
    let subscription;
    if (!claimed.count) {
      const prior = await tx.billingOrder.findUnique({where:{id}});
      if (!prior?.subscription_id || prior.payment_id !== payment || !company_id) throw failed();
      subscription = await tx.subscription.findFirstOrThrow({where:{id:prior.subscription_id,company_id}});
    } else {
      if (await tx.subscription.count({where:{OR:[{payment_id:payment},{razorpay_order_id:id}]}})) throw failed();
      if (!company_id) {
        if (renewal || actor.role !== "BUILDER") throw failed();
        const user = await tx.user.findFirstOrThrow({where:{id:actor.sub,is_active:true,company_id:null,memberships:{none:{}}}});
        const company = await tx.company.create({data:{name:user.name+"'s Workspace"}});
        company_id = company.id;
        await tx.user.update({where:{id:actor.sub,company_id:null},data:{company_id}});
        await tx.companyMembership.create({data:{user_id:actor.sub,company_id,roles:["BUILDER"]}});
      } else {
        await tx.companyMembership.findFirstOrThrow({where:{user_id:actor.sub,company_id,status:"ACTIVE",roles:{has:actor.role}}});
        await tx.company.update({where:{id:company_id},data:{updated_at:new Date()}});
      }
      const now = new Date();
      const previous = await tx.subscription.findFirst({where:{company_id},orderBy:{created_at:"desc"}});
      const end = new Date(renewal && previous && ["ACTIVE","EXPIRING_SOON"].includes(previous.status)
        ? Math.max(now.getTime(), Math.min(previous.end_date.getTime(),previous.expires_at?.getTime()??Infinity)) : now.getTime());
      const day = end.getUTCDate();
      end.setUTCDate(1);
      end.setUTCMonth(end.getUTCMonth()+order.duration_months);
      end.setUTCDate(Math.min(day,new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate()));
      await tx.subscription.updateMany({where:{company_id,status:{in:["ACTIVE","TRIAL_ACTIVE","EXPIRING_SOON","PENDING_TRIAL"]}},data:{status:"EXPIRED"}});
      subscription = await tx.subscription.create({data:{company_id,user_id:actor.sub,plan:order.plan,
        duration_months:order.duration_months,start_date:now,end_date:end,status:"ACTIVE",type:"PAID",
        starts_at:now,expires_at:end,price:order.amount_paise/100,currency:order.currency,payment_id:payment,razorpay_order_id:id}});
      await tx.billingOrder.update({where:{id},data:{company_id,subscription_id:subscription.id,activated_at:now}});
      await tx.user.update({where:{id:actor.sub,is_active:true,company_id},data:{subscription_status:"ACTIVE"}});
      await tx.refreshToken.update({where:{id:actor.sid!,user_id:actor.sub,revoked:false},data:{company_id}});
    }
    const user = await tx.user.findUniqueOrThrow({where:{id:actor.sub},select:{id:true,name:true,email:true,phone:true,
      profile_completed:true,onboarded:true,company_id:true,subscription_status:true}});
    return {subscription,user:{...user,role:actor.role,crm_role:"BUILDER"},
      accessToken:signAccessToken({...actor,company_id})};
  }, {timeout:15000});
}

export async function completeProfile(userId: string, data: { name: string; phone: string; city: string; state: string }) {
  return prisma.user.update({
    where: { id: userId },
    data: {
      name: data.name,
      phone: data.phone,
      city: data.city,
      state: data.state,
      profile_completed: true,
    },
  });
}

// ─── Renew Subscription ───────────────────────────────────

export async function getSubscriptionStatus(
  userId: string,
  companyId?: string | null
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      subscription_status: true,
      profile_completed: true,
      company_id: true,
    },
  });

  if (!user) throw new Error("User not found");

  const effectiveCompanyId = companyId || user.company_id;
  const entitlements = await getCompanyEntitlements(effectiveCompanyId, userId);

  // Retrieve active subscription
  let sub = null;
  if (effectiveCompanyId) {
    sub = await getCompanySubscription(effectiveCompanyId);
  }

  let daysRemaining = 0;
  if (sub && (sub.end_date || sub.expires_at)) {
    const end = sub.end_date || sub.expires_at;
    const diff = new Date(end!).getTime() - Date.now();
    daysRemaining = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }

  return {
    subscription_status: entitlements.status,
    profile_completed: user.profile_completed,
    entitlements,
    subscription: sub
      ? {
          id: sub.id,
          plan: sub.plan,
          duration_months: sub.duration_months,
          type: sub.type,
          status: sub.status,
          price: sub.price,
          is_demo: sub.is_demo,
          starts_at: sub.start_date || sub.starts_at,
          expires_at: sub.end_date || sub.expires_at,
          days_remaining: daysRemaining,
        }
      : null,
  };
}

// ─── Cron / Batch Expiry Checking ────────────────────────

export async function checkExpiringSubscriptions() {
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  // 1. Expire all past due subscriptions that are not demo accounts
  const expiredSubs = await prisma.subscription.updateMany({
    where: {
      is_demo: false,
      status: { in: ["ACTIVE", "EXPIRING_SOON", "TRIAL_ACTIVE"] },
      OR: [
        { end_date: { lt: now } },
        { expires_at: { lt: now } },
      ],
    },
    data: { status: "EXPIRED" },
  });

  // 2. Mark expiring soon within 7 days
  const expiringSoon = await prisma.subscription.updateMany({
    where: {
      is_demo: false,
      status: "ACTIVE",
      OR: [
        { end_date: { gte: now, lte: in7Days } },
        { expires_at: { gte: now, lte: in7Days } },
      ],
    },
    data: { status: "EXPIRING_SOON" },
  });

  return {
    expired_count: expiredSubs.count,
    expiring_soon_count: expiringSoon.count,
    timestamp: now,
  };
}

// ─── Select Plan (Manual/Direct selection) ───────────────

export async function requestTrial(userId: string, sid: string, activeRole: import('@/types').Role) {
  return prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"trial/"+userId}))`;
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) throw new Error("User not found");

    if (user.subscription_status === "ACTIVE") {
      throw new Error("You already have an active subscription");
    }
    if (user.subscription_status === "TRIAL_ACTIVE") {
      throw new Error("You already have an active trial");
    }
    if (user.subscription_status === "PENDING_TRIAL") {
      throw new Error("Your trial request is already awaiting admin approval");
    }

    if (await tx.subscription.count({where:{OR:[{user_id:userId}, ...(user.company_id ? [{company_id:user.company_id}] : [])]}}))
      throw new Error("A trial or plan has already been issued.");
    // Ensure workspace exists
    let companyId = user.company_id;
    if (!companyId) {
      const existingMembership = await tx.companyMembership.findFirst({
        where: { user_id: userId, status: "ACTIVE" },
        select: { company_id: true },
      });
      if (existingMembership) {
        companyId = existingMembership.company_id;
      } else {
        const company = await tx.company.create({
          data: { name: `${user.name}'s Workspace` },
        });
        companyId = company.id;
        await tx.companyMembership.create({
          data: { user_id: userId, company_id: company.id, roles: ["BUILDER"], status: "ACTIVE" },
        });
      }
    }

    const subscription = await tx.subscription.create({data:{company_id:companyId,user_id:userId,
      type:"TRIAL",plan:"ENTERPRISE",status:"PENDING_TRIAL",duration_months:1,price:0,currency:"INR"}});
    const updatedUser = await tx.user.update({
      where: { id: userId },
      data: {
        subscription_status: "PENDING_TRIAL",
        company_id: companyId,
      },
    });

    // Issue refreshed access token with company_id
    await tx.refreshToken.update({ where: { id: sid, user_id: userId, revoked: false }, data: { company_id: companyId } });
    const accessToken = signAccessToken({ sid,
      sub: updatedUser.id,
      email: updatedUser.email || updatedUser.username || "",
      role: activeRole as any,
      company_id: companyId,
    });

    return {
      subscription,
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email || updatedUser.username || "",
        role: activeRole,
        company_id: companyId,
        subscription_status: "PENDING_TRIAL",
        onboarded: updatedUser.onboarded,
        profile_completed: updatedUser.profile_completed,
      },
      accessToken,
    };
  },{timeout:15000});
}

// ─── Admin Approval: Trial ────────────────────────────────

import {pendingTrial} from "./platform.service";
export const approveTrial=(id:string,actor:string,reason:string)=>pendingTrial(id,"APPROVE",actor,reason);
export const rejectTrial=(id:string,actor:string,reason:string)=>pendingTrial(id,"REJECT",actor,reason);

export async function getAllUsersForAdmin() {
  const users = await prisma.user.findMany({
    where: {
      OR: [
        { role: "BUILDER" },
        { memberships: { some: { status: "ACTIVE", roles: { has: "BUILDER" } } } },
      ],
    },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      city: true,
      state: true,
      subscription_status: true,
      profile_completed: true,
      company_id: true,
      created_at: true,
      company: {
        select: {
          id: true,
          name: true,
          subscriptions: { orderBy: [{ created_at: "desc" }, { id: "desc" }], take: 1 },
        },
      },
    },
    orderBy: { created_at: "desc" },
  });
  return users.map(({ company, ...u }) => {
    const current = company?.subscriptions[0];
    const sub = current && effectivePlan(current);
    const daysRemaining = sub?.is_demo
      ? 9999
      : sub?.is_active
        ? Math.max(0, Math.ceil((+sub.end_date - Date.now()) / 86400000))
        : 0;
    return {
      ...u,
      company_name: company?.name || null,
      subscription_status: sub?.status || "NONE",
      latest_subscription: sub
        ? {
            id: sub.id,
            type: sub.type,
            status: sub.status,
            amount: sub.price,
            is_demo: sub.is_demo,
            starts_at: sub.start_date,
            expires_at: sub.end_date,
            days_remaining: daysRemaining,
            payment_id: sub.payment_id,
          }
        : null,
    };
  });
}
