// @ts-nocheck
import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok, created, badRequest, forbidden, notFound } from "@/lib/response";

// GET /api/approvals — Get pending approvals + chains
export const GET = withAuth(async (req: NextRequest, user) => {
  const companyId = user.company_id;
  if (!companyId) return ok({ chains: [], pending: [], logs: [] });

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type"); // "chains", "pending", "logs"
  const entityType = searchParams.get("entity_type");
  const entityId = searchParams.get("entity_id");

  if (type === "chains") {
    const chains = await prisma.approvalChain.findMany({
      where: { company_id: companyId },
      include: { steps: { orderBy: { step_order: "asc" } } }
    });
    return ok(chains);
  }

  if (type === "logs" && entityType && entityId) {
    const logs = await prisma.approvalLog.findMany({
      where: { company_id: companyId, entity_type: entityType, entity_id: entityId },
      include: { user: { select: { name: true, email: true, role: true } } },
      orderBy: { created_at: "asc" }
    });
    return ok(logs);
  }

  // Default: return pending items summary
  const pendingExpenses = await prisma.expense.count({ where: { company_id: companyId, status: "PENDING" } });
  const pendingPOs = await prisma.purchaseOrder.count({ where: { company_id: companyId, status: "PENDING" } });
  const pendingLeaves = await prisma.leave.count({ where: { worker: { company_id: companyId }, status: "PENDING" } });
  const pendingMRs = await prisma.materialRequest.count({ where: { site: { company_id: companyId }, status: "SUBMITTED" } });

  const chains = await prisma.approvalChain.findMany({
    where: { company_id: companyId },
    include: { steps: { orderBy: { step_order: "asc" } } }
  });

  const recentLogs = await prisma.approvalLog.findMany({
    where: { company_id: companyId },
    include: { user: { select: { name: true, role: true } } },
    orderBy: { created_at: "desc" },
    take: 20
  });

  return ok({
    summary: {
      expenses: pendingExpenses,
      purchaseOrders: pendingPOs,
      leaves: pendingLeaves,
      materialRequests: pendingMRs,
      total: pendingExpenses + pendingPOs + pendingLeaves + pendingMRs
    },
    chains,
    recentLogs
  });
});

// POST /api/approvals — Create chain or process approval action
export const POST = withAuth(async (req: NextRequest, user) => {
  const body = await req.json();
  const companyId = user.company_id;
  if (!companyId) return badRequest("Company not found");

  // Create or update approval chain
  if (body.action === "create_chain") {
    if (!["ADMIN", "BUILDER"].includes(user.role)) return forbidden();
    const { entity_type, name, steps } = body;
    if (!entity_type || !name || !steps?.length) {
      return badRequest("entity_type, name, and steps are required");
    }

    // Upsert: delete existing chain for this entity_type, then create new
    const existing = await prisma.approvalChain.findUnique({
      where: { company_id_entity_type: { company_id: companyId, entity_type } }
    });
    if (existing) {
      await prisma.approvalStep.deleteMany({ where: { chain_id: existing.id } });
      await prisma.approvalChain.delete({ where: { id: existing.id } });
    }

    const chain = await prisma.approvalChain.create({
      data: {
        company_id: companyId,
        entity_type,
        name,
        steps: {
          create: steps.map((s: any, idx: number) => ({
            step_order: idx + 1,
            role: s.role,
            label: s.label || null
          }))
        }
      },
      include: { steps: { orderBy: { step_order: "asc" } } }
    });

    return created(chain);
  }

  // Process approval action
  if (body.action === "approve" || body.action === "reject") {
    const { entity_type, entity_id, comments } = body;
    if (!entity_type || !entity_id) {
      return badRequest("entity_type and entity_id are required");
    }

    if (typeof entity_id !== "string" || typeof entity_type !== "string") return badRequest("Invalid entity");
    return prisma.$transaction(async tx => {
      const target = {
        EXPENSE: tx.expense, PO: tx.purchaseOrder, LEAVE: tx.leave, MATERIAL_REQUEST: tx.materialRequest,
      };
      if (!Object.hasOwn(target, entity_type)) return badRequest("Unsupported approval type");
      const table = target[entity_type];
      const where = { id: entity_id, status: entity_type === "MATERIAL_REQUEST"
        ? { in: ["SUBMITTED", "PENDING_APPROVAL"] } : "PENDING" };
      if (!await table.findFirst({ where, select: { id: true } })) return notFound("Pending request");

      const chain = await tx.approvalChain.findUnique({
        where: { company_id_entity_type: { company_id: companyId, entity_type } },
        include: { steps: { orderBy: { step_order: "asc" } } },
      });
      const previous = await tx.approvalLog.findFirst({
        where: { company_id: companyId, entity_type, entity_id },
        orderBy: { step_order: "desc" },
      });
      const currentStep = (previous?.step_order || 0) + 1;
      const totalSteps = chain?.steps.length || 1;
      const assigned = chain?.steps[currentStep - 1]?.role;
      if (currentStep > totalSteps || (assigned ? user.role !== assigned :
        !["BUILDER", "ADMIN"].includes(user.role))) return forbidden();

      if (user.role === "BUILDER") {
        const module = entity_type === "LEAVE" ? "leaves" : entity_type === "MATERIAL_REQUEST" ? "material-requests" : "finance";
        if (!await tx.rolePermission.count({ where: { role: user.role, permission: { module, action: "approve" } } })) return forbidden();
      }
      const isFinal = currentStep === totalSteps || body.action === "reject";
      const status = body.action === "approve" ? "APPROVED" : "REJECTED";
      if (isFinal) {
        const data = { status };
        if (["LEAVE","MATERIAL_REQUEST"].includes(entity_type)) data.approved_by = user.sub;
        if (entity_type === "LEAVE") data.approved_at = new Date();
        await table.update({ where, data });
      }
      const log = await tx.approvalLog.create({ data: {
        company_id: companyId, entity_type, entity_id, step_order: currentStep,
        role: user.role, action: status, user_id: user.sub, comments: comments || null,
      } });
      return ok({ log, isFinal, currentStep, totalSteps });
    }, { isolationLevel: "Serializable" });
  }
  return badRequest("Invalid action");
});
