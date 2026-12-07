import { JWTPayload } from "../../types";
import { prisma } from "../../lib/prisma";
import { badRequest, forbidden } from "../../lib/response";
import { getCrmUserContext } from "../crm/crm-permissions";

export async function checkHrmAccess(user: JWTPayload) {
  if (!user.company_id) {
    return { ok: false as const, error: badRequest("No company context") };
  }

  // Dedicated HR users have full HRM access without needing CRM lead/sales permissions
  if (user.role === "HR") {
    const membership = await prisma.companyMembership.findUnique({
      where: {
        user_id_company_id: {
          user_id: user.sub,
          company_id: user.company_id,
        },
      },
      select: { status: true, roles: true },
    });

    if (membership && membership.status !== "ACTIVE") {
      return {
        ok: false as const,
        error: forbidden("Your company membership is inactive."),
      };
    }

    return {
      ok: true as const,
      companyId: user.company_id,
      isHr: true,
      crmCtx: null,
    };
  }

  // Also check if a multi-role member has HR in their active company membership roles
  const membership = await prisma.companyMembership.findUnique({
    where: {
      user_id_company_id: {
        user_id: user.sub,
        company_id: user.company_id,
      },
    },
    select: { status: true, roles: true },
  });

  if (membership?.status === "ACTIVE" && membership.roles.includes("HR")) {
    return {
      ok: true as const,
      companyId: user.company_id,
      isHr: true,
      crmCtx: null,
    };
  }

  const crmCtx = await getCrmUserContext(user);
  if (!crmCtx) {
    return {
      ok: false as const,
      error: forbidden("You do not have HRM permissions in this company."),
    };
  }

  if (crmCtx.crmRole === "TELECALLER") {
    return {
      ok: false as const,
      error: forbidden("Telecallers cannot access HRM management. Management or HR permissions required."),
    };
  }

  return { ok: true as const, companyId: user.company_id, isHr: false, crmCtx };
}
