import { JWTPayload } from "../../types";
import { badRequest, forbidden } from "../../lib/response";
import { getCrmUserContext } from "../crm/crm-permissions";

export async function checkHrmAccess(user: JWTPayload) {
  if (!user.company_id) {
    return { ok: false as const, error: badRequest("No company context") };
  }

  const crmCtx = await getCrmUserContext(user);
  if (!crmCtx) {
    return {
      ok: false as const,
      error: forbidden("You do not have CRM permissions in this company."),
    };
  }

  if (crmCtx.crmRole === "TELECALLER") {
    return {
      ok: false as const,
      error: forbidden("Telecallers cannot access HRM management. Management permissions required."),
    };
  }

  return { ok: true as const, companyId: user.company_id, crmCtx };
}
