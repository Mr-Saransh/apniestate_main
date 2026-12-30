import { NextRequest } from "next/server";
import { z } from "zod";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { isWorkspaceAdminRole } from "@/middleware/policy";
import { resolveUserCompanyId } from "@/modules/finance/expense-auth";
import { ok, notFound, forbidden, badRequest, serverError } from "@/lib/response";

type Ctx = { params: Promise<{ id: string }> };

const UpdateEmployeeReportSchema = z.object({
  status: z.enum(["OPEN", "IN_REVIEW", "RESOLVED", "DISMISSED"]).optional(),
  builder_reply: z.string().trim().max(4000).optional().nullable(),
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().min(5).max(4000).optional(),
  category: z
    .enum([
      "ISSUE",
      "MISTAKE_CORRECTION",
      "SAFETY",
      "MATERIAL",
      "FINANCE_QUERY",
      "HR_GRIEVANCE",
      "CRM_ESCALATION",
      "FEEDBACK",
      "OTHER",
    ])
    .optional(),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
  project_id: z.string().trim().optional().nullable(),
  attachment_url: z.string().trim().max(2048).optional().nullable(),
});

export const PATCH = withAuth(async (req: NextRequest, user, ctx?: Ctx) => {
  try {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const { id } = await ctx!.params;
    const existing = await prisma.employeeReport.findFirst({
      where: { id, company_id: companyId },
    });
    if (!existing) return notFound("Report");

    const isBuilder = isWorkspaceAdminRole(user.role);
    const isOwnerOfReport = existing.reporter_id === user.sub;

    if (!isBuilder && !isOwnerOfReport) {
      return forbidden("You do not have permission to update this report.");
    }

    const body = await req.json();
    const parsed = UpdateEmployeeReportSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues.map((i) => i.message).join(", "));
    }

    const input = parsed.data;
    const data: Record<string, any> = {};

    if (!isBuilder) {
      if (existing.status !== "OPEN") {
        return forbidden("Reviewed reports can only be updated by Builder / Admin.");
      }
      if (input.status !== undefined || input.builder_reply !== undefined) {
        return forbidden("Only Builder / Admin can update review status or reply.");
      }
      if (input.title !== undefined) data.title = input.title;
      if (input.description !== undefined) data.description = input.description;
      if (input.category !== undefined) data.category = input.category;
      if (input.priority !== undefined) data.priority = input.priority;
      if (input.attachment_url !== undefined) data.attachment_url = input.attachment_url || null;
      if (input.project_id !== undefined) {
        if (input.project_id) {
          const proj = await prisma.project.findFirst({
            where: { id: input.project_id, company_id: companyId },
            select: { id: true },
          });
          if (!proj) return badRequest("Project not found in workspace.");
          data.project_id = proj.id;
        } else {
          data.project_id = null;
        }
      }
    } else {
      if (input.status !== undefined) {
        data.status = input.status;
        data.reviewed_by = user.sub;
        data.reviewed_at = new Date();
      }
      if (input.builder_reply !== undefined) {
        data.builder_reply = input.builder_reply || null;
        data.reviewed_by = user.sub;
        data.reviewed_at = new Date();
      }
      if (input.title !== undefined) data.title = input.title;
      if (input.description !== undefined) data.description = input.description;
      if (input.category !== undefined) data.category = input.category;
      if (input.priority !== undefined) data.priority = input.priority;
      if (input.attachment_url !== undefined) data.attachment_url = input.attachment_url || null;
      if (input.project_id !== undefined) {
        if (input.project_id) {
          const proj = await prisma.project.findFirst({
            where: { id: input.project_id, company_id: companyId },
            select: { id: true },
          });
          if (!proj) return badRequest("Project not found in workspace.");
          data.project_id = proj.id;
        } else {
          data.project_id = null;
        }
      }
    }

    const updated = await prisma.employeeReport.update({
      where: { id },
      data,
      include: {
        project: { select: { id: true, name: true } },
        reporter: { select: { id: true, name: true, email: true, role: true } },
        reviewer: { select: { id: true, name: true, role: true } },
      },
    });

    if (isBuilder && (input.status !== undefined || input.builder_reply !== undefined) && existing.reporter_id !== user.sub) {
      await prisma.notification.create({
        data: {
          user_id: existing.reporter_id,
          company_id: companyId,
          title: `Report Update (${updated.status}): ${updated.title}`,
          message: updated.builder_reply || `Builder marked your report as ${updated.status}.`,
          type: updated.status === "RESOLVED" ? "SUCCESS" : "INFO",
          entity_type: "EmployeeReport",
          entity_id: updated.id,
        },
      });
    }

    const hideIdentity = updated.is_anonymous && updated.reporter_id !== user.sub;
    return ok(
      {
        ...updated,
        reporter_id: hideIdentity ? null : updated.reporter_id,
        reporter: hideIdentity
          ? { id: null, name: "Anonymous Employee", email: null, role: updated.reporter_role }
          : updated.reporter,
      },
      "Report updated"
    );
  } catch (err: any) {
    console.error("Employee report PATCH error:", err);
    return serverError(err?.message || "Failed to update report");
  }
});

export const DELETE = withAuth(async (_req: NextRequest, user, ctx?: Ctx) => {
  try {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const { id } = await ctx!.params;
    const existing = await prisma.employeeReport.findFirst({
      where: { id, company_id: companyId },
    });
    if (!existing) return notFound("Report");

    const isBuilder = isWorkspaceAdminRole(user.role);
    const isOwnerOfReport = existing.reporter_id === user.sub;

    if (!isBuilder && !(isOwnerOfReport && existing.status === "OPEN")) {
      return forbidden("Only Builder / Admin or the sender (while Open) can delete this report.");
    }

    await prisma.employeeReport.delete({ where: { id } });
    return ok(null, "Report deleted");
  } catch (err: any) {
    console.error("Employee report DELETE error:", err);
    return serverError(err?.message || "Failed to delete report");
  }
});
