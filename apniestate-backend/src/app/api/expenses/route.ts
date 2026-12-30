import { NextRequest } from "next/server";
import { withPermission } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, created, forbidden, badRequest } from "@/lib/response";
import {
  assertProjectAccess,
  getAuthorizedProjectIdsForUser,
  isCompanyOwnerRole,
  isOrgFinanceRole,
  resolveSingleDayWindow,
  resolveUserCompanyId,
} from "@/modules/finance/expense-auth";
import { syncProjectFinancialSnapshots } from "@/modules/budgets/budgets.service";

export const GET = withPermission("finance.read", async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const projectId = url.searchParams.get("project_id");
  const scope = url.searchParams.get("scope");
  const dateParam = url.searchParams.get("date");

  const companyId = await resolveUserCompanyId(user);
  if (!companyId) {
    return forbidden("Organization workspace is required.");
  }

  const enforceSingleDay =
    user.role === "SITE_SUPERVISOR" || Boolean(dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam));
  const dayWindow = enforceSingleDay ? resolveSingleDayWindow(dateParam) : null;
  const dateFilter = dayWindow ? { date: { gte: dayWindow.dayStart, lt: dayWindow.nextDayStart } } : {};

  if (scope === "org") {
    if (!isOrgFinanceRole(user.role)) {
      return forbidden("Only Builders, Admins, or Accountants can view organization-wide expenses.");
    }
    const orgProjects = await prisma.project.findMany({
      where: { company_id: companyId },
      select: { id: true },
    });
    const orgProjectIds = orgProjects.map((p) => p.id);
    const expenses = await prisma.expense.findMany({
      where: {
        OR: [
          { company_id: companyId },
          ...(orgProjectIds.length > 0 ? [{ project_id: { in: orgProjectIds } }] : []),
        ],
      },
      include: {
        project: { select: { id: true, name: true } },
        site: { select: { id: true, name: true } },
        user: { select: { id: true, name: true, role: true } },
      },
      orderBy: [{ date: "desc" }, { created_at: "desc" }],
    });
    return ok(expenses);
  }

  if (!projectId) {
    // Non-org users get only expenses from their assigned projects (single day for Site Supervisor)
    const allowedProjectIds = await getAuthorizedProjectIdsForUser(user);
    if (allowedProjectIds.length === 0) return ok([]);
    const expenses = await prisma.expense.findMany({
      where: {
        project_id: { in: allowedProjectIds },
        OR: [{ company_id: companyId }, { company_id: null }],
        ...dateFilter,
      },
      include: {
        project: { select: { id: true, name: true } },
        site: { select: { id: true, name: true } },
        user: { select: { id: true, name: true, role: true } },
      },
      orderBy: [{ date: "desc" }, { created_at: "desc" }],
    });
    return ok(expenses);
  }

  // Strictly enforce org + project-assignment check before returning any project data
  const access = await assertProjectAccess(user, projectId);
  if (!access.ok) {
    return Response.json({ success: false, message: access.error }, { status: access.status });
  }

  const includePoMirror = isOrgFinanceRole(user.role);
  const [expenses, pos] = await Promise.all([
    prisma.expense.findMany({
      where: {
        project_id: projectId,
        OR: [{ company_id: companyId }, { company_id: null }],
        ...dateFilter,
      },
      include: {
        project: { select: { id: true, name: true } },
        site: { select: { id: true, name: true } },
        user: { select: { id: true, name: true, role: true } },
      },
      orderBy: [{ date: "desc" }, { created_at: "desc" }],
    }),
    includePoMirror
      ? prisma.purchaseOrder.findMany({
          where: {
            project_id: projectId,
            status: { in: ["APPROVED", "SENT"] },
          },
          orderBy: { created_at: "desc" },
          include: { vendor: true, items: { include: { material: true } } },
        })
      : Promise.resolve([]),
  ]);

  const mappedPOs = pos.map((po) => {
    const desc = po.items.map((i) => i.material?.name || "Material").join(", ");
    return {
      id: po.id,
      amount: po.total_amount,
      category: "Materials",
      description: desc ? `Materials: ${desc}` : `PO #${po.po_number}`,
      date: po.created_at,
      status: po.status === "APPROVED" ? "APPROVED" : "PENDING",
      project_id: po.project_id,
      source_type: "PO",
      receipt_url: null,
    };
  });

  const merged = [...expenses, ...mappedPOs].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return ok(merged);
});

export const POST = withPermission("finance.create", async (req: NextRequest, user) => {
  const body = await req.json();

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return badRequest("Amount must be a positive number.");
  }

  const category = String(body.category || "").trim();
  if (!category) {
    return badRequest("Category is required.");
  }

  let projectId: string | null = body.project_id || null;
  if (!projectId && body.site_id) {
    const site = await prisma.site.findUnique({
      where: { id: String(body.site_id) },
      select: { project_id: true },
    });
    projectId = site?.project_id || null;
  }

  if (!projectId && !isOrgFinanceRole(user.role)) {
    return badRequest("Project ID is required when recording a project expense.");
  }

  let companyId = await resolveUserCompanyId(user);
  if (projectId) {
    const access = await assertProjectAccess(user, projectId);
    if (!access.ok) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
    companyId = access.project.company_id || access.companyId;
  }

  const isOwner = isCompanyOwnerRole(user.role);
  const resolvedStatus =
    isOwner && body.status && ["PENDING", "APPROVED", "REJECTED", "PAID"].includes(body.status)
      ? body.status
      : isOwner
      ? "APPROVED"
      : "PENDING";

  const expense = await prisma.expense.create({
    data: {
      amount,
      category,
      description: body.description || null,
      project_id: projectId,
      site_id: body.site_id || null,
      company_id: companyId,
      receipt_url: body.receipt_url || null,
      date: body.date ? new Date(body.date) : new Date(),
      user_id: user.sub,
      status: resolvedStatus,
    },
    include: {
      project: { select: { id: true, name: true } },
      site: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, role: true } },
    },
  });

  await syncProjectFinancialSnapshots(projectId);
  return created(expense, "Expense logged successfully");
});
