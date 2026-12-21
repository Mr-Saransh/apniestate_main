import { canManageAccount } from "@/modules/users/users.service";
import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { withCrmAuth, invalidateAuthUserCache } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, badRequest, forbidden, notFound, serverError } from "@/lib/response";
import { getCrmUserContext, invalidateCrmContextCache } from "@/modules/crm/crm-permissions";
import { crmAnalyticsCache } from "@/modules/crm/folder-access";
import { deactivateHrmEmployeeForUser, reactivateHrmEmployeeForUser } from "@/modules/hrm/hrm-sync.service";

// PATCH /api/crm/team/[id] — Suspend, activate, or remove CRM team member
export const PATCH = withCrmAuth(async (req, user, context) => {
  try {
    if (!user.company_id) return badRequest("No company context");

    const crmCtx = await getCrmUserContext(user);
    if (!crmCtx) {
      return forbidden("You do not have CRM permissions in this company.");
    }

    if (crmCtx.crmRole === "TELECALLER") {
      return forbidden("Telecallers cannot manage team members.");
    }

    const { id: targetUserId } = await context.params;
    const body = await req.json();
    const { action, reassignToUserId, password } = body;

    // Find target user's membership in this company
    const targetMembership = await prisma.companyMembership.findUnique({
      where: {
        user_id_company_id: {
          user_id: targetUserId,
          company_id: user.company_id,
        },
      },
    });

    if (!targetMembership) {
      return notFound("Team member not found in this company.");
    }

    const isTargetBuilder = targetMembership.roles.includes("BUILDER") || targetMembership.roles.includes("ADMIN");
    const isTargetManager = targetMembership.roles.includes("CRM_MANAGER");
    const isTargetHr = targetMembership.roles.includes("HR");

    // Protection rules:
    // No one can suspend or remove the Builder
    if (targetUserId === user.sub || (crmCtx.crmRole === "CRM_MANAGER" &&
      !targetMembership.roles.every(r => ["TELECALLER", "SALES_EXECUTIVE"].includes(r)))) return forbidden();
    if (action === "change_password" && (crmCtx.crmRole !== "BUILDER" ||
      !await canManageAccount(targetUserId, user.company_id))) return forbidden();
    if (isTargetBuilder) {
      return forbidden("Cannot modify builder/owner account.");
    }

    // CRM Manager cannot suspend or remove another CRM Manager or HR account
    if (crmCtx.crmRole === "CRM_MANAGER" && (isTargetManager || isTargetHr)) {
      return forbidden("CRM Managers cannot modify another CRM Manager or HR account.");
    }

    // Handle optional lead reassignment before action
    if (reassignToUserId) {
      // Verify recipient belongs to this company and is active
      const recipient = await prisma.companyMembership.findUnique({
        where: {
          user_id_company_id: {
            user_id: reassignToUserId,
            company_id: user.company_id,
          },
        },
      });

      if (!recipient || recipient.status !== "ACTIVE") {
        return badRequest("Reassignment recipient must be an active team member.");
      }

      await prisma.crmLead.updateMany({
        where: {
          company_id: user.company_id,
          assigned_to: targetUserId,
        },
        data: {
          assigned_to: reassignToUserId,
        },
      });
      crmAnalyticsCache.deletePrefix(`${user.company_id}_`);
    }

    if (action === "suspend") {
      await prisma.$transaction(async (tx) => {
        await tx.companyMembership.update({
          where: { id: targetMembership.id },
          data: { status: "INACTIVE" },
        });
        await tx.refreshToken.updateMany({ where: { user_id: targetUserId, company_id: user.company_id }, data: { revoked: true } });
        await deactivateHrmEmployeeForUser(tx, user.company_id!, targetUserId);
      });
      invalidateCrmContextCache(targetUserId, user.company_id);
      invalidateAuthUserCache(targetUserId);
      return ok(null, "Member suspended successfully");
    } else if (action === "activate") {
      await prisma.$transaction(async (tx) => {
        await tx.companyMembership.update({
          where: { id: targetMembership.id },
          data: { status: "ACTIVE" },
        });
        await reactivateHrmEmployeeForUser(tx, user.company_id!, targetUserId);
      });
      invalidateCrmContextCache(targetUserId, user.company_id);
      invalidateAuthUserCache(targetUserId);
      return ok(null, "Member activated successfully");
    } else if (action === "change_password") {
      if (crmCtx.crmRole !== "BUILDER") {
        return forbidden("Only Builders / Admins can change team member passwords.");
      }

      const newPassword = password ? String(password).trim() : "";
      if (newPassword.length < 6) {
        return badRequest("Password must be at least 6 characters long.");
      }

      const password_hash = await bcrypt.hash(newPassword, 12);
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: targetUserId },
          data: { password_hash },
        });
        await tx.refreshToken.updateMany({
          where: { user_id: targetUserId },
          data: { revoked: true },
        });
      });

      invalidateAuthUserCache(targetUserId);
      return ok(null, "Password updated successfully");
    } else if (action === "remove") {
      if (crmCtx.crmRole !== "BUILDER") {
        return forbidden("Only builders can completely remove team members.");
      }

      await prisma.$transaction(async (tx) => {
        await tx.companyMembership.delete({
          where: { id: targetMembership.id },
        });
        await tx.refreshToken.updateMany({ where: { user_id: targetUserId, company_id: user.company_id }, data: { revoked: true } });
        await deactivateHrmEmployeeForUser(tx, user.company_id!, targetUserId);
      });
      invalidateCrmContextCache(targetUserId, user.company_id);
      invalidateAuthUserCache(targetUserId);

      return ok(null, "Member removed from company successfully");
    } else {
      return badRequest("Invalid action. Must be suspend, activate, change_password, or remove.");
    }
  } catch (err: any) {
    console.error("CRM Team member update error:", err);
    return serverError(err.message);
  }
});
