import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { effectivePlan, invalidateEntitlementsCache } from "./entitlement.service";
import { ActionError } from "./platform.service";
import type { Prisma } from "@prisma/client";

const DAY_MS = 86400000;
const SUB_ORDER = [{ created_at: "desc" as const }, { id: "desc" as const }];

export const userStatusSchema = z.object({
  active: z.boolean(),
  reason: z.string().trim().min(3).max(400),
  request_id: z.string().uuid(),
}).strict();

export const terminateUserSchema = z.object({
  reason: z.string().trim().min(3).max(400),
  request_id: z.string().uuid(),
  confirm: z.literal("DELETE"),
  delete_team: z.boolean().optional(),
}).strict();

export type UserStatusInput = z.infer<typeof userStatusSchema>;
export type TerminateUserInput = z.infer<typeof terminateUserSchema>;

function isBuilderRole(role: string, roles: string[]): boolean {
  return role === "BUILDER" || roles.includes("BUILDER");
}

export async function getAdminOverview() {
  const [users, companies, projectCounts] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        phone: true,
        city: true,
        state: true,
        role: true,
        is_active: true,
        platform_controlled: true,
        profile_completed: true,
        onboarded: true,
        company_id: true,
        subscription_status: true,
        created_at: true,
        memberships: {
          select: {
            company_id: true,
            roles: true,
            status: true,
            created_at: true,
          },
          orderBy: { created_at: "asc" },
        },
      },
      orderBy: { created_at: "desc" },
    }),
    prisma.company.findMany({
      select: {
        id: true,
        name: true,
        created_at: true,
        subscriptions: { orderBy: SUB_ORDER, take: 1 },
      },
    }),
    prisma.project.groupBy({
      by: ["company_id"],
      _count: { _all: true },
    }),
  ]);

  const projectCountMap = new Map<string, number>();
  for (const row of projectCounts) {
    if (row.company_id) projectCountMap.set(row.company_id, row._count._all);
  }

  const companyInfoMap = new Map<
    string,
    {
      id: string;
      name: string;
      status: string;
      is_demo: boolean;
      is_paid_active: boolean;
      days_remaining: number;
      latest_subscription: {
        id: string;
        type: string | null;
        status: string;
        amount: number | null;
        is_demo: boolean;
        starts_at: string;
        expires_at: string;
        days_remaining: number;
        payment_id: string | null;
      } | null;
    }
  >();

  for (const c of companies) {
    const raw = c.subscriptions[0];
    const sub = raw ? effectivePlan(raw) : null;
    const isDemo = Boolean(sub?.is_demo);
    const daysRemaining = isDemo
      ? 9999
      : sub?.is_active
        ? Math.max(0, Math.ceil((+sub.end_date - Date.now()) / DAY_MS))
        : 0;
    const isPaidActive =
      Boolean(sub?.is_active) &&
      !isDemo &&
      (sub?.type === "PAID" || Boolean(sub?.payment_id) || (sub?.price ?? 0) > 0);
    companyInfoMap.set(c.id, {
      id: c.id,
      name: c.name,
      status: sub?.status || "NONE",
      is_demo: isDemo,
      is_paid_active: isPaidActive,
      days_remaining: daysRemaining,
      latest_subscription: sub
        ? {
            id: sub.id,
            type: sub.type,
            status: sub.status,
            amount: sub.price,
            is_demo: isDemo,
            starts_at: sub.start_date.toISOString(),
            expires_at: sub.end_date.toISOString(),
            days_remaining: daysRemaining,
            payment_id: sub.payment_id,
          }
        : null,
    });
  }

  // Pick primary builder per company (oldest active BUILDER membership, falling back to role === BUILDER)
  const primaryBuilderByCompany = new Map<string, { id: string; name: string; email: string | null }>();
  const usersAsc = [...users].sort((a, b) => +a.created_at - +b.created_at);

  for (const u of usersAsc) {
    for (const m of u.memberships) {
      if (m.status === "ACTIVE" && m.roles.includes("BUILDER") && !primaryBuilderByCompany.has(m.company_id)) {
        primaryBuilderByCompany.set(m.company_id, { id: u.id, name: u.name, email: u.email });
      }
    }
  }
  for (const u of usersAsc) {
    if (u.company_id && u.role === "BUILDER" && !primaryBuilderByCompany.has(u.company_id)) {
      primaryBuilderByCompany.set(u.company_id, { id: u.id, name: u.name, email: u.email });
    }
  }
  for (const u of usersAsc) {
    for (const m of u.memberships) {
      if (m.roles.includes("BUILDER") && !primaryBuilderByCompany.has(m.company_id)) {
        primaryBuilderByCompany.set(m.company_id, { id: u.id, name: u.name, email: u.email });
      }
    }
  }

  const enrichedUsers = users.map((u) => {
    const activeMembership = u.memberships.find((m) => m.company_id === u.company_id && m.status === "ACTIVE") ||
      u.memberships.find((m) => m.status === "ACTIVE") ||
      u.memberships[0];
    const effectiveCompanyId = u.company_id || activeMembership?.company_id || null;
    const companyRoles = activeMembership?.roles?.length ? activeMembership.roles : [u.role];
    const allRoles = Array.from(new Set([u.role, ...u.memberships.flatMap((m) => m.roles)]));
    const isBuilder = isBuilderRole(u.role, allRoles);
    const companyInfo = effectiveCompanyId ? companyInfoMap.get(effectiveCompanyId) : undefined;
    const ownerBuilder = effectiveCompanyId ? primaryBuilderByCompany.get(effectiveCompanyId) || null : null;

    const membershipCompanyIds = Array.from(
      new Set([u.company_id, ...u.memberships.map((m) => m.company_id)].filter((x): x is string => Boolean(x)))
    );

    return {
      id: u.id,
      name: u.name,
      email: u.email,
      username: u.username,
      phone: u.phone,
      city: u.city,
      state: u.state,
      role: u.role,
      company_roles: companyRoles,
      is_builder: isBuilder,
      is_active: u.is_active,
      platform_controlled: u.platform_controlled,
      profile_completed: u.profile_completed,
      onboarded: u.onboarded,
      company_id: effectiveCompanyId,
      company_name: companyInfo?.name || null,
      company_ids: membershipCompanyIds,
      owner_builder_id: ownerBuilder && ownerBuilder.id !== u.id ? ownerBuilder.id : isBuilder ? u.id : null,
      owner_builder_name: ownerBuilder && ownerBuilder.id !== u.id ? ownerBuilder.name : isBuilder ? u.name : null,
      owner_builder_email: ownerBuilder && ownerBuilder.id !== u.id ? ownerBuilder.email : isBuilder ? u.email : null,
      subscription_status: companyInfo?.status || "NONE",
      is_demo: Boolean(companyInfo?.is_demo),
      is_paid_active: Boolean(companyInfo?.is_paid_active),
      project_count: effectiveCompanyId ? projectCountMap.get(effectiveCompanyId) || 0 : 0,
      created_at: u.created_at.toISOString(),
      latest_subscription: companyInfo?.latest_subscription || null,
    };
  });

  // Build Builder list with all accounts created under each builder
  const builders = enrichedUsers
    .filter((u) => u.is_builder)
    .map((builder) => {
      const builderCompanies = new Set<string>(builder.company_ids);
      const subAccounts = enrichedUsers.filter(
        (candidate) =>
          candidate.id !== builder.id &&
          candidate.company_ids.some((cid) => builderCompanies.has(cid))
      );
      return {
        ...builder,
        account_count: subAccounts.length,
        accounts: subAccounts,
      };
    });

  const stats = {
    total_users: enrichedUsers.length,
    total_builders: builders.length,
    total_team_accounts: enrichedUsers.filter((u) => !u.is_builder).length,
    paid_active: builders.filter((b) => b.subscription_status === "ACTIVE" && !b.is_demo && b.is_paid_active).length,
    trial_active: builders.filter((b) => b.subscription_status === "TRIAL_ACTIVE").length,
    pending_trials: builders.filter((b) => b.subscription_status === "PENDING_TRIAL").length,
    expired: builders.filter((b) => ["EXPIRED", "TRIAL_EXPIRED"].includes(b.subscription_status)).length,
    deactivated: enrichedUsers.filter((u) => !u.is_active).length,
  };

  return { builders, users: enrichedUsers, stats };
}

export async function toggleUserActive(userId: string, active: boolean, actor: string, reason: string, requestId: string) {
  return prisma.$transaction(async (tx) => {
    const operation_key = "panel/" + requestId;
    const previous = await tx.platformAction.findUnique({ where: { operation_key } });
    if (previous) {
      if (previous.user_id !== userId || previous.actor !== actor) {
        throw new ActionError("Request already used.");
      }
      return previous;
    }

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, is_active: true, company_id: true },
    });
    if (!user) throw new ActionError("User not found.");
    if (user.is_active === active) {
      throw new ActionError(active ? "Account is already active." : "Account is already deactivated.");
    }

    await tx.user.update({ where: { id: user.id }, data: { is_active: active } });
    if (!active) {
      await tx.refreshToken.updateMany({ where: { user_id: user.id, revoked: false }, data: { revoked: true } });
    }

    return tx.platformAction.create({
      data: {
        operation_key,
        company_id: user.company_id,
        user_id: user.id,
        action: active ? "ENABLE_ACCOUNT" : "DISABLE_ACCOUNT",
        actor,
        reason: `${user.name}${user.email ? ` (${user.email})` : ""}: ${reason}`,
        previous_status: user.is_active ? "ENABLED" : "DISABLED",
        new_status: active ? "ENABLED" : "DISABLED",
      },
    });
  }, { timeout: 15000 });
}

async function reassignUserRecords(tx: Prisma.TransactionClient, fromUserId: string, toUserId: string) {
  // Nullable FKs -> null out cleanly
  await Promise.all([
    tx.project.updateMany({ where: { manager_id: fromUserId }, data: { manager_id: null } }),
    tx.site.updateMany({ where: { supervisor_id: fromUserId }, data: { supervisor_id: null } }),
    tx.task.updateMany({ where: { assignee_id: fromUserId }, data: { assignee_id: null } }),
    tx.leave.updateMany({ where: { approved_by: fromUserId }, data: { approved_by: null } }),
    tx.materialRequest.updateMany({ where: { approved_by: fromUserId }, data: { approved_by: null } }),
    tx.materialIssue.updateMany({ where: { approved_by: fromUserId }, data: { approved_by: null } }),
    tx.resignation.updateMany({ where: { reviewed_by: fromUserId }, data: { reviewed_by: null } }),
    tx.bOQ.updateMany({ where: { approved_by: fromUserId }, data: { approved_by: null } }),
    tx.crmLead.updateMany({ where: { assigned_to: fromUserId }, data: { assigned_to: null } }),
    tx.subContractorProjectAssignment.updateMany({ where: { created_by: fromUserId }, data: { created_by: null } }),
    tx.subContractorExpense.updateMany({ where: { approved_by: fromUserId }, data: { approved_by: null } }),
    tx.subContractorTask.updateMany({ where: { approved_by: fromUserId }, data: { approved_by: null } }),
    tx.hrmEmployee.updateMany({ where: { user_id: fromUserId }, data: { user_id: null } }),
  ]);

  // Required FKs -> reassign to fallback owner so company business data & subscriptions remain intact
  await Promise.all([
    tx.subscription.updateMany({ where: { user_id: fromUserId }, data: { user_id: toUserId } }),
    tx.project.updateMany({ where: { builder_id: fromUserId }, data: { builder_id: toUserId } }),
    tx.task.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
    tx.taskComment.updateMany({ where: { user_id: fromUserId }, data: { user_id: toUserId } }),
    tx.materialRequest.updateMany({ where: { requested_by: fromUserId }, data: { requested_by: toUserId } }),
    tx.inventoryTransaction.updateMany({ where: { user_id: fromUserId }, data: { user_id: toUserId } }),
    tx.purchaseRequest.updateMany({ where: { requested_by: fromUserId }, data: { requested_by: toUserId } }),
    tx.purchaseOrder.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
    tx.rFQ.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
    tx.goodsReceiptNote.updateMany({ where: { received_by: fromUserId }, data: { received_by: toUserId } }),
    tx.materialIssue.updateMany({ where: { requested_by: fromUserId }, data: { requested_by: toUserId } }),
    tx.vendorRating.updateMany({ where: { user_id: fromUserId }, data: { user_id: toUserId } }),
    tx.expense.updateMany({ where: { user_id: fromUserId }, data: { user_id: toUserId } }),
    tx.budget.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
    tx.cashbook.updateMany({ where: { recorded_by: fromUserId }, data: { recorded_by: toUserId } }),
    tx.document.updateMany({ where: { uploaded_by: fromUserId }, data: { uploaded_by: toUserId } }),
    tx.dailyReport.updateMany({ where: { submitted_by: fromUserId }, data: { submitted_by: toUserId } }),
    tx.weeklyReport.updateMany({ where: { generated_by: fromUserId }, data: { generated_by: toUserId } }),
    tx.report.updateMany({ where: { generated_by: fromUserId }, data: { generated_by: toUserId } }),
    tx.activityLog.updateMany({ where: { user_id: fromUserId }, data: { user_id: toUserId } }),
    tx.invitation.updateMany({ where: { invited_by: fromUserId }, data: { invited_by: toUserId } }),
    tx.projectAssignment.updateMany({ where: { assigned_by: fromUserId }, data: { assigned_by: toUserId } }),
    tx.siteAssignment.updateMany({ where: { assigned_by: fromUserId }, data: { assigned_by: toUserId } }),
    tx.attachment.updateMany({ where: { uploaded_by: fromUserId }, data: { uploaded_by: toUserId } }),
    tx.approvalLog.updateMany({ where: { user_id: fromUserId }, data: { user_id: toUserId } }),
    tx.bOQ.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
    tx.crmLeadFolder.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
    tx.crmLead.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
    tx.crmFollowup.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
    tx.crmActivity.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
    tx.crmDeal.updateMany({ where: { created_by: fromUserId }, data: { created_by: toUserId } }),
  ]);

  // Personal attendance / resignation records owned strictly by the deleted user
  await tx.siteAttendance.deleteMany({ where: { worker_id: fromUserId } });
  await tx.resignation.deleteMany({ where: { user_id: fromUserId } });
}

async function deleteStandaloneUserRecords(tx: Prisma.TransactionClient, userId: string) {
  await Promise.all([
    tx.siteAttendance.deleteMany({ where: { worker_id: userId } }),
    tx.resignation.deleteMany({ where: { user_id: userId } }),
    tx.activityLog.deleteMany({ where: { user_id: userId } }),
    tx.approvalLog.deleteMany({ where: { user_id: userId } }),
    tx.taskComment.deleteMany({ where: { user_id: userId } }),
    tx.invitation.deleteMany({ where: { invited_by: userId } }),
    tx.projectAssignment.deleteMany({ where: { OR: [{ user_id: userId }, { assigned_by: userId }] } }),
    tx.siteAssignment.deleteMany({ where: { OR: [{ user_id: userId }, { assigned_by: userId }] } }),
    tx.vendorRating.deleteMany({ where: { user_id: userId } }),
    tx.reminder.deleteMany({ where: { user_id: userId } }),
    tx.notification.deleteMany({ where: { user_id: userId } }),
    tx.refreshToken.deleteMany({ where: { user_id: userId } }),
    tx.companyMembership.deleteMany({ where: { user_id: userId } }),
    tx.crmLeadFolderAccess.deleteMany({ where: { user_id: userId } }),
    tx.hrmEmployee.updateMany({ where: { user_id: userId }, data: { user_id: null } }),
  ]);
}

async function deleteWorkspaceGraph(
  tx: Prisma.TransactionClient,
  companyId: string,
  exclusiveUserIds: string[]
) {
  const [projects, vendors, materials] = await Promise.all([
    tx.project.findMany({ where: { company_id: companyId }, select: { id: true } }),
    tx.vendor.findMany({ where: { company_id: companyId }, select: { id: true } }),
    tx.material.findMany({ where: { company_id: companyId }, select: { id: true } }),
  ]);
  const projectIds = projects.map((p) => p.id);
  const sites = await tx.site.findMany({
    where: projectIds.length ? { OR: [{ company_id: companyId }, { project_id: { in: projectIds } }] } : { company_id: companyId },
    select: { id: true },
  });
  const siteIds = sites.map((s) => s.id);
  const vendorIds = vendors.map((v) => v.id);
  const materialIds = materials.map((m) => m.id);
  const usersFilter = exclusiveUserIds.length ? exclusiveUserIds : ["__none__"];

  // Wave 1: Leaf records referencing projects/sites/materials/vendors/users/parents.
  // Pure parent-owned children (TaskComment/TaskAttachment/TaskDependency, DuePayment,
  // SubContractorExpense/SubContractorTask, CrmFollowup, BOQCategory/BOQItem, *Item,
  // DocumentVersion/DocumentTag, ApprovalStep, WorkerDocument/WorkerEmergencyContact,
  // HrmAttendance/HrmLeave/HrmSalary) cascade from their parents below unless noted.
  await Promise.all([
    tx.crmActivity.deleteMany({ where: { OR: [{ company_id: companyId }, { created_by: { in: usersFilter } }] } }),
    tx.crmDeal.deleteMany({ where: { OR: [{ company_id: companyId }, { created_by: { in: usersFilter } }] } }),
    tx.financeDue.deleteMany({ where: { company_id: companyId } }),
    tx.subContractorProjectAssignment.deleteMany({
      where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }, ...(projectIds.length ? [{ project_id: { in: projectIds } }] : [])] },
    }),
    tx.task.deleteMany({
      where: { OR: [{ company_id: companyId }, { created_by: { in: usersFilter } }, ...(projectIds.length ? [{ project_id: { in: projectIds } }] : [])] },
    }),
    tx.approvalLog.deleteMany({ where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }] } }),
    tx.materialConsumption.deleteMany({
      where: {
        OR: [
          ...(siteIds.length ? [{ site_id: { in: siteIds } }] : []),
          ...(materialIds.length ? [{ material_id: { in: materialIds } }] : []),
          { dpr: { OR: [{ company_id: companyId }, { submitted_by: { in: usersFilter } }] } },
        ],
      },
    }),
    tx.weeklyReport.deleteMany({ where: { OR: [{ company_id: companyId }, { generated_by: { in: usersFilter } }] } }),
    ...(projectIds.length
      ? [
          tx.changeOrder.deleteMany({ where: { project_id: { in: projectIds } } }),
          tx.projectDelay.deleteMany({ where: { project_id: { in: projectIds } } }),
          tx.projectRisk.deleteMany({ where: { project_id: { in: projectIds } } }),
        ]
      : []),
    ...(materialIds.length
      ? [
          tx.bOQItem.deleteMany({ where: { material_id: { in: materialIds } } }),
          tx.materialIssueItem.deleteMany({ where: { material_id: { in: materialIds } } }),
          tx.goodsReceiptNoteItem.deleteMany({ where: { material_id: { in: materialIds } } }),
          tx.quotationItem.deleteMany({ where: { material_id: { in: materialIds } } }),
          tx.rFQItem.deleteMany({ where: { material_id: { in: materialIds } } }),
          tx.purchaseOrderItem.deleteMany({ where: { material_id: { in: materialIds } } }),
          tx.purchaseRequestItem.deleteMany({ where: { material_id: { in: materialIds } } }),
        ]
      : []),
    tx.materialIssue.deleteMany({
      where: { OR: [{ requested_by: { in: usersFilter } }, ...(siteIds.length ? [{ site_id: { in: siteIds } }] : [])] },
    }),
    tx.goodsReceiptNote.deleteMany({
      where: { OR: [{ received_by: { in: usersFilter } }, ...(siteIds.length ? [{ site_id: { in: siteIds } }] : [])] },
    }),
    ...(vendorIds.length ? [tx.quotation.deleteMany({ where: { vendor_id: { in: vendorIds } } })] : []),
    tx.purchaseRequest.deleteMany({ where: { requested_by: { in: usersFilter } } }),
    tx.materialRequest.deleteMany({
      where: { OR: [{ requested_by: { in: usersFilter } }, ...(siteIds.length ? [{ site_id: { in: siteIds } }] : []), ...(materialIds.length ? [{ material_id: { in: materialIds } }] : [])] },
    }),
    tx.inventoryTransaction.deleteMany({
      where: { OR: [{ user_id: { in: usersFilter } }, { item: { company_id: companyId } }] },
    }),
    tx.vendorRating.deleteMany({ where: { OR: [{ user_id: { in: usersFilter } }, ...(vendorIds.length ? [{ vendor_id: { in: vendorIds } }] : [])] } }),
    tx.equipmentLog.deleteMany({ where: { equipment: { company_id: companyId } } }),
    tx.labourLog.deleteMany({
      where: { OR: [{ category: { company_id: companyId } }, ...(siteIds.length ? [{ site_id: { in: siteIds } }] : [])] },
    }),
    tx.workerWage.deleteMany({ where: { worker: { company_id: companyId } } }),
    tx.workerTransfer.deleteMany({
      where: { OR: [{ worker: { company_id: companyId } }, ...(siteIds.length ? [{ from_site_id: { in: siteIds } }, { to_site_id: { in: siteIds } }] : [])] },
    }),
    tx.workerAttendance.deleteMany({
      where: { OR: [{ worker: { company_id: companyId } }, ...(siteIds.length ? [{ site_id: { in: siteIds } }] : [])] },
    }),
    tx.leave.deleteMany({
      where: { OR: [{ worker: { company_id: companyId } }, { approved_by: { in: usersFilter } }] },
    }),
    tx.siteAttendance.deleteMany({
      where: { OR: [{ worker_id: { in: usersFilter } }, ...(siteIds.length ? [{ site_id: { in: siteIds } }] : [])] },
    }),
    tx.payment.deleteMany({ where: { company_id: companyId } }),
    tx.expense.deleteMany({ where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }] } }),
    tx.budget.deleteMany({ where: { OR: [{ company_id: companyId }, { created_by: { in: usersFilter } }] } }),
    tx.cashbook.deleteMany({ where: { OR: [{ company_id: companyId }, { recorded_by: { in: usersFilter } }] } }),
    tx.document.deleteMany({ where: { OR: [{ company_id: companyId }, { uploaded_by: { in: usersFilter } }] } }),
    tx.attachment.deleteMany({ where: { OR: [{ company_id: companyId }, { uploaded_by: { in: usersFilter } }] } }),
    tx.report.deleteMany({ where: { OR: [{ company_id: companyId }, { generated_by: { in: usersFilter } }] } }),
    tx.resignation.deleteMany({ where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }] } }),
    tx.activityLog.deleteMany({ where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }] } }),
    tx.notification.deleteMany({ where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }] } }),
    tx.reminder.deleteMany({ where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }] } }),
    tx.invitation.deleteMany({ where: { OR: [{ company_id: companyId }, { invited_by: { in: usersFilter } }] } }),
    tx.projectAssignment.deleteMany({ where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }, { assigned_by: { in: usersFilter } }] } }),
    tx.siteAssignment.deleteMany({ where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }, { assigned_by: { in: usersFilter } }] } }),
    tx.refreshToken.deleteMany({ where: { OR: [{ company_id: companyId }, { user_id: { in: usersFilter } }] } }),
    tx.companyMembership.deleteMany({ where: { company_id: companyId } }),
    tx.subscription.deleteMany({ where: { company_id: companyId } }),
  ]);

  // Wave 2: Records cleared by Wave 1 (DPRs, BOQs, POs, RFQs, inventory, equipment, workers, invoices, CRM leads, approvals)
  await Promise.all([
    tx.crmLead.deleteMany({ where: { OR: [{ company_id: companyId }, { created_by: { in: usersFilter } }] } }),
    tx.approvalChain.deleteMany({ where: { company_id: companyId } }),
    tx.bOQ.deleteMany({
      where: { OR: [{ created_by: { in: usersFilter } }, ...(projectIds.length ? [{ project_id: { in: projectIds } }] : [])] },
    }),
    tx.dailyReport.deleteMany({ where: { OR: [{ company_id: companyId }, { submitted_by: { in: usersFilter } }] } }),
    tx.rFQ.deleteMany({ where: { OR: [{ company_id: companyId }, { created_by: { in: usersFilter } }] } }),
    tx.purchaseOrder.deleteMany({ where: { OR: [{ company_id: companyId }, { created_by: { in: usersFilter } }] } }),
    tx.inventoryItem.deleteMany({
      where: { OR: [{ company_id: companyId }, ...(siteIds.length ? [{ site_id: { in: siteIds } }] : []), ...(materialIds.length ? [{ material_id: { in: materialIds } }] : [])] },
    }),
    tx.equipment.deleteMany({ where: { company_id: companyId } }),
    tx.labourCategory.deleteMany({ where: { company_id: companyId } }),
    tx.worker.deleteMany({ where: { company_id: companyId } }),
    tx.invoice.deleteMany({ where: { company_id: companyId } }),
  ]);

  // Wave 3: Materials, milestones, labour teams, CRM folders/properties/partners
  await Promise.all([
    tx.crmLeadFolder.deleteMany({ where: { OR: [{ company_id: companyId }, { created_by: { in: usersFilter } }] } }),
    tx.crmProperty.deleteMany({ where: { company_id: companyId } }),
    tx.channelPartner.deleteMany({ where: { company_id: companyId } }),
    ...(projectIds.length ? [tx.milestone.deleteMany({ where: { project_id: { in: projectIds } } })] : []),
    tx.material.deleteMany({ where: { company_id: companyId } }),
    ...(siteIds.length ? [tx.labourTeam.deleteMany({ where: { site_id: { in: siteIds } } })] : []),
  ]);

  // Wave 4: Finance entities & sites
  await Promise.all([
    tx.account.deleteMany({ where: { company_id: companyId } }),
    tx.vendor.deleteMany({ where: { company_id: companyId } }),
    tx.contractor.deleteMany({ where: { company_id: companyId } }),
    tx.subcontractor.deleteMany({ where: { company_id: companyId } }),
    tx.site.deleteMany({ where: { OR: [{ company_id: companyId }, ...(projectIds.length ? [{ project_id: { in: projectIds } }] : [])] } }),
  ]);

  // Wave 5: Projects
  await tx.project.deleteMany({ where: { OR: [{ company_id: companyId }, { builder_id: { in: usersFilter } }] } });

  // Wave 6: Unlink shared multi-workspace users cleanly, then delete exclusive users
  const remainingUsers = await tx.user.findMany({
    where: {
      OR: [{ company_id: companyId }, { last_workspace_id: companyId }],
      id: { notIn: exclusiveUserIds },
    },
    select: {
      id: true,
      company_id: true,
      last_workspace_id: true,
      memberships: { where: { company_id: { not: companyId }, status: "ACTIVE" }, select: { company_id: true }, take: 1 },
    },
  });
  if (remainingUsers.length) {
    await Promise.all(
      remainingUsers.map((shared) => {
        const fallbackCompany = shared.memberships[0]?.company_id ?? null;
        return tx.user.update({
          where: { id: shared.id },
          data: {
            ...(shared.company_id === companyId ? { company_id: fallbackCompany } : {}),
            ...(shared.last_workspace_id === companyId ? { last_workspace_id: fallbackCompany } : {}),
          },
        });
      })
    );
  }
  if (exclusiveUserIds.length) {
    await tx.user.deleteMany({ where: { id: { in: exclusiveUserIds } } });
  }

  // Wave 7: Delete company (cascades Hrm*, Document*, CompanySetting, CrmLeadFolderAccess, etc.)
  await tx.company.delete({ where: { id: companyId } });
}

export async function terminateDeleteUser(userId: string, actor: string, input: TerminateUserInput) {
  const result = await prisma.$transaction(async (tx) => {
    const operation_key = "panel/" + input.request_id;
    const previous = await tx.platformAction.findUnique({ where: { operation_key } });
    if (previous) {
      if (previous.user_id !== userId || previous.actor !== actor) {
        throw new ActionError("Request already used.");
      }
      return {
        deleted_users: 0,
        company_deleted: previous.action === "DELETE_BUILDER_AND_TEAM",
        company_id: previous.company_id,
        action_log: previous,
      };
    }

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        company_id: true,
        is_active: true,
        memberships: { select: { company_id: true, roles: true, status: true } },
      },
    });
    if (!user) throw new ActionError("User not found.");

    const primaryCompanyId =
      user.company_id ||
      user.memberships.find((m) => m.roles.includes("BUILDER"))?.company_id ||
      user.memberships[0]?.company_id ||
      null;

    // Never allow deleting demo accounts accidentally
    if (primaryCompanyId) {
      const demoCount = await tx.subscription.count({ where: { company_id: primaryCompanyId, is_demo: true } });
      if (demoCount > 0 && isBuilderRole(user.role, user.memberships.flatMap((m) => m.roles))) {
        throw new ActionError("Demo builder accounts cannot be deleted.");
      }
    }

    const isBuilder = isBuilderRole(user.role, user.memberships.flatMap((m) => m.roles));
    const wantsTeamDelete = Boolean(input.delete_team && isBuilder && primaryCompanyId);

    let deletedUsers = 1;
    let companyDeleted = false;

    if (primaryCompanyId && wantsTeamDelete) {
      const members = await tx.user.findMany({
        where: {
          OR: [
            { company_id: primaryCompanyId },
            { memberships: { some: { company_id: primaryCompanyId } } },
          ],
        },
        select: {
          id: true,
          memberships: { select: { company_id: true } },
        },
      });
      const exclusiveUserIds = Array.from(
        new Set([
          user.id,
          ...members
            .filter((m) => m.memberships.every((mem) => mem.company_id === primaryCompanyId))
            .map((m) => m.id),
        ])
      );
      await deleteWorkspaceGraph(tx, primaryCompanyId, exclusiveUserIds);
      deletedUsers = exclusiveUserIds.length;
      companyDeleted = true;
    } else if (primaryCompanyId) {
      // Find another user in this company (prefer BUILDER) to safely inherit business records
      const fallbackMember = await tx.companyMembership.findFirst({
        where: { company_id: primaryCompanyId, user_id: { not: user.id }, status: "ACTIVE" },
        orderBy: [{ created_at: "asc" }],
        select: { user_id: true, roles: true },
      });
      const fallbackBuilder = await tx.companyMembership.findFirst({
        where: { company_id: primaryCompanyId, user_id: { not: user.id }, roles: { has: "BUILDER" } },
        select: { user_id: true },
      });
      const fallbackUser = await tx.user.findFirst({
        where: { company_id: primaryCompanyId, id: { not: user.id } },
        select: { id: true },
      });
      const fallbackUserId = fallbackBuilder?.user_id || fallbackMember?.user_id || fallbackUser?.id || null;

      if (isBuilder && fallbackUserId && !fallbackBuilder) {
        throw new ActionError(
          "This builder still has team accounts under them. Check 'Also delete all team accounts under this builder' to terminate completely."
        );
      }

      if (fallbackUserId) {
        await reassignUserRecords(tx, user.id, fallbackUserId);
        await tx.user.delete({ where: { id: user.id } });
      } else {
        // Solo builder/user with no other members in the company -> clean up entire workspace graph
        await deleteWorkspaceGraph(tx, primaryCompanyId, [user.id]);
        companyDeleted = true;
      }
    } else {
      // Standalone user with no company
      await deleteStandaloneUserRecords(tx, user.id);
      await tx.user.delete({ where: { id: user.id } });
    }

    const action_log = await tx.platformAction.create({
      data: {
        operation_key,
        company_id: companyDeleted ? null : primaryCompanyId,
        user_id: user.id,
        action: companyDeleted ? "DELETE_BUILDER_AND_TEAM" : "DELETE_USER",
        actor,
        reason: `Deleted ${user.name}${user.email ? ` (${user.email})` : ""}${deletedUsers > 1 ? ` + ${deletedUsers - 1} team account(s)` : ""}: ${input.reason}`,
        previous_status: user.is_active ? "ENABLED" : "DISABLED",
        new_status: "DELETED",
      },
    });

    return { deleted_users: deletedUsers, company_deleted: companyDeleted, company_id: primaryCompanyId, action_log };
  }, { maxWait: 10000, timeout: 120000 });

  if (result.company_id) {
    invalidateEntitlementsCache(result.company_id);
  }
  return result;
}
