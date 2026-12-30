import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { isWorkspaceAdminRole } from "@/middleware/policy";
import { assertProjectAccess, resolveUserCompanyId } from "@/modules/finance/expense-auth";
import { getIstDayWindow, syncProjectFinancialSnapshots } from "@/modules/budgets/budgets.service";
import { ok, forbidden, notFound, badRequest } from "@/lib/response";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/cashbook/[id] — Admin / Builder correction of mistaken cashbook entries
export const PATCH = withAuth(async (req: NextRequest, user, ctx?: Ctx) => {
  if (!isWorkspaceAdminRole(user.role)) {
    return forbidden("Only Admin or Builder can edit cashbook transactions.");
  }

  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return forbidden("Organization workspace is required.");

  const { id } = await ctx!.params;
  const existing = await prisma.cashbook.findUnique({ where: { id } });
  if (!existing) return notFound("Cashbook entry");

  const recordCompanyId = existing.company_id;
  if (recordCompanyId && recordCompanyId !== companyId) {
    return forbidden("Cross-organization cashbook modification denied.");
  }
  if (existing.project_id) {
    const access = await assertProjectAccess(user, existing.project_id);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
  }

  const body = await req.json();
  const dataToUpdate: Record<string, any> = {};

  if (body.amount !== undefined) {
    const amt = Number(body.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return badRequest("Amount must be greater than zero.");
    }
    dataToUpdate.amount = amt;
  }
  if (body.type !== undefined) {
    if (body.type !== "CREDIT" && body.type !== "DEBIT") {
      return badRequest("Type must be CREDIT or DEBIT.");
    }
    dataToUpdate.type = body.type;
  }
  if (body.category !== undefined) {
    dataToUpdate.category = String(body.category || "Other").trim();
  }
  if (body.description !== undefined) {
    dataToUpdate.description = body.description ? String(body.description).trim() : null;
  }
  if (body.reference !== undefined) {
    dataToUpdate.reference = body.reference ? String(body.reference).trim() : null;
  }
  if (body.date !== undefined && body.date) {
    const parsedDate = new Date(String(body.date).slice(0, 10));
    const { dayStart } = getIstDayWindow();
    dataToUpdate.date = !isNaN(parsedDate.getTime()) ? parsedDate : dayStart;
  }

  const updated = await prisma.cashbook.update({
    where: { id },
    data: dataToUpdate,
    include: { recorder: { select: { name: true } } },
  });

  await prisma.activityLog.create({
    data: {
      user_id: user.sub,
      company_id: companyId,
      entity_type: "Cashbook",
      entity_id: id,
      action: "UPDATE",
      metadata: { amount: updated.amount, type: updated.type },
    },
  });

  await syncProjectFinancialSnapshots(updated.project_id || existing.project_id);
  return ok({ ...updated, recorderName: updated.recorder?.name }, "Transaction updated");
});

// DELETE /api/cashbook/[id] — Admin / Builder removal of mistaken cashbook entries
export const DELETE = withAuth(async (_req: NextRequest, user, ctx?: Ctx) => {
  if (!isWorkspaceAdminRole(user.role)) {
    return forbidden("Only Admin or Builder can delete cashbook transactions.");
  }

  const companyId = await resolveUserCompanyId(user);
  if (!companyId) return forbidden("Organization workspace is required.");

  const { id } = await ctx!.params;
  const existing = await prisma.cashbook.findUnique({ where: { id } });
  if (!existing) return notFound("Cashbook entry");

  if (existing.company_id && existing.company_id !== companyId) {
    return forbidden("Cross-organization cashbook deletion denied.");
  }
  if (existing.project_id) {
    const access = await assertProjectAccess(user, existing.project_id);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
  }

  await prisma.cashbook.delete({ where: { id } });
  await prisma.activityLog.create({
    data: {
      user_id: user.sub,
      company_id: companyId,
      entity_type: "Cashbook",
      entity_id: id,
      action: "DELETE",
      metadata: { amount: existing.amount, type: existing.type },
    },
  });

  await syncProjectFinancialSnapshots(existing.project_id);
  return ok(null, "Transaction deleted");
});
