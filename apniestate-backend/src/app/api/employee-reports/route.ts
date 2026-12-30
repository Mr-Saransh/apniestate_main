import { NextRequest } from "next/server";
import { z } from "zod";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { isWorkspaceAdminRole } from "@/middleware/policy";
import { resolveUserCompanyId } from "@/modules/finance/expense-auth";
import { ok, created, badRequest, forbidden, serverError } from "@/lib/response";

const VALID_CATEGORIES = [
  "ISSUE",
  "MISTAKE_CORRECTION",
  "SAFETY",
  "MATERIAL",
  "FINANCE_QUERY",
  "HR_GRIEVANCE",
  "CRM_ESCALATION",
  "FEEDBACK",
  "OTHER",
] as const;

const VALID_PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;

const CreateEmployeeReportSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(160),
  description: z.string().trim().min(5, "Details must be at least 5 characters").max(4000),
  category: z.enum(VALID_CATEGORIES).default("OTHER"),
  priority: z.enum(VALID_PRIORITIES).default("NORMAL"),
  project_id: z.string().trim().optional().nullable(),
  attachment_url: z.string().trim().max(2048).optional().nullable(),
  is_anonymous: z.boolean().optional().default(false),
});

export const GET = withAuth(async (req: NextRequest, user) => {
  try {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const isBuilder = isWorkspaceAdminRole(user.role);
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const category = url.searchParams.get("category");
    const priority = url.searchParams.get("priority");
    const projectId = url.searchParams.get("project_id");

    const where: Record<string, any> = { company_id: companyId };
    if (!isBuilder) {
      where.reporter_id = user.sub;
    }
    if (status && status !== "ALL") where.status = status;
    if (category && category !== "ALL") where.category = category;
    if (priority && priority !== "ALL") where.priority = priority;
    if (projectId && projectId !== "ALL") where.project_id = projectId;

    const [reports, openCount] = await Promise.all([
      prisma.employeeReport.findMany({
        where,
        include: {
          project: { select: { id: true, name: true } },
          reporter: { select: { id: true, name: true, email: true, role: true } },
          reviewer: { select: { id: true, name: true, role: true } },
        },
        orderBy: [{ created_at: "desc" }],
        take: 150,
      }),
      prisma.employeeReport.count({
        where: {
          company_id: companyId,
          status: { in: ["OPEN", "IN_REVIEW"] },
          ...(isBuilder ? {} : { reporter_id: user.sub }),
        },
      }),
    ]);

    const safeReports = reports.map((r) => {
      const hideIdentity = r.is_anonymous && r.reporter_id !== user.sub;
      return {
        ...r,
        reporter_id: hideIdentity ? null : r.reporter_id,
        reporter: hideIdentity
          ? { id: null, name: "Anonymous Employee", email: null, role: r.reporter_role }
          : r.reporter,
      };
    });

    return ok({
      reports: safeReports,
      open_count: openCount,
      is_builder_view: isBuilder,
    });
  } catch (err: any) {
    console.error("Employee reports GET error:", err);
    return serverError(err?.message || "Failed to fetch reports");
  }
});

export const POST = withAuth(async (req: NextRequest, user) => {
  try {
    const companyId = await resolveUserCompanyId(user);
    if (!companyId) return forbidden("Organization workspace is required.");

    const body = await req.json();
    const parsed = CreateEmployeeReportSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest(parsed.error.issues.map((i) => i.message).join(", "));
    }

    const input = parsed.data;
    let verifiedProjectId: string | null = null;
    if (input.project_id) {
      const proj = await prisma.project.findFirst({
        where: { id: input.project_id, company_id: companyId },
        select: { id: true },
      });
      if (!proj) return badRequest("Selected project was not found in your organization.");
      verifiedProjectId = proj.id;
    }

    const report = await prisma.employeeReport.create({
      data: {
        company_id: companyId,
        project_id: verifiedProjectId,
        reporter_id: user.sub,
        reporter_role: user.role,
        category: input.category,
        priority: input.priority,
        title: input.title,
        description: input.description,
        attachment_url: input.attachment_url || null,
        is_anonymous: Boolean(input.is_anonymous),
        status: "OPEN",
      },
      include: {
        project: { select: { id: true, name: true } },
        reporter: { select: { id: true, name: true, email: true, role: true } },
        reviewer: { select: { id: true, name: true, role: true } },
      },
    });

    // Notify all active Builders / Admins in the organization
    const builderMemberships = await prisma.companyMembership.findMany({
      where: {
        company_id: companyId,
        status: "ACTIVE",
        roles: { hasSome: ["BUILDER", "ADMIN"] },
      },
      select: { user_id: true },
    });

    const recipientIds = Array.from(
      new Set(builderMemberships.map((m) => m.user_id).filter((id) => id !== user.sub))
    );

    if (recipientIds.length > 0) {
      const senderLabel = input.is_anonymous
        ? "Anonymous Employee"
        : report.reporter?.name || user.email || "Team Member";
      await prisma.notification.createMany({
        data: recipientIds.map((uid) => ({
          user_id: uid,
          company_id: companyId,
          title: `Report from ${senderLabel}: ${input.title}`,
          message: input.description.slice(0, 180),
          type: input.priority === "URGENT" || input.priority === "HIGH" ? "ALERT" : "INFO",
          entity_type: "EmployeeReport",
          entity_id: report.id,
        })),
      });
    }

    return created(report, "Report sent to Builder");
  } catch (err: any) {
    console.error("Employee reports POST error:", err);
    return serverError(err?.message || "Failed to submit report");
  }
});
