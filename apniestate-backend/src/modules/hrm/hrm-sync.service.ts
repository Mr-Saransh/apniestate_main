import { prisma } from "@/lib/prisma";
import { getCompanySettingJson, setCompanySettingJson } from "@/lib/company-settings";

export type EmploymentInput = {
  designation?: string | null;
  department?: string | null;
  joining_date?: string | Date | null;
  employment_type?: string | null;
  salary_amount?: number | string | null;
  monthly_salary?: number | string | null;
  salary_frequency?: string | null;
  assigned_project_id?: string | null;
  payroll_eligible?: boolean | null;
  notes?: string | null;
};

export interface HrmOrganizationSettings {
  expected_checkin_time: string;
  expected_checkout_time: string;
  grace_period_minutes: number;
  working_days: string[];
  weekly_holidays: string[];
  salary_cycle: "MONTHLY" | "BIWEEKLY" | "WEEKLY";
  salary_payday: number;
  default_currency: string;
  currency_symbol: string;
  attendance_requires_manual_checkin: boolean;
}

export const DEFAULT_HRM_SETTINGS: HrmOrganizationSettings = {
  expected_checkin_time: "09:00",
  expected_checkout_time: "18:00",
  grace_period_minutes: 15,
  working_days: ["MON", "TUE", "WED", "THU", "FRI", "SAT"],
  weekly_holidays: ["SUN"],
  salary_cycle: "MONTHLY",
  salary_payday: 5,
  default_currency: "INR",
  currency_symbol: "₹",
  attendance_requires_manual_checkin: true,
};

const ROLE_TO_DESIGNATION: Record<string, string> = {
  BUILDER: "Director / Builder",
  ADMIN: "Administrator",
  PROJECT_MANAGER: "Project Manager",
  SITE_SUPERVISOR: "Site Supervisor / Engineer",
  ACCOUNTANT: "Accountant",
  INVENTORY_MANAGER: "Inventory Manager",
  CRM_MANAGER: "CRM Manager",
  TELECALLER: "Sales Executive",
  SALES_EXECUTIVE: "Sales Executive",
  HR: "HR Executive",
  WORKER: "Site Worker",
  SUB_CONTRACTOR: "Sub Contractor",
};

const ROLE_TO_DEPARTMENT: Record<string, string> = {
  BUILDER: "Executive",
  ADMIN: "Administration",
  PROJECT_MANAGER: "Projects & Construction",
  SITE_SUPERVISOR: "Site Engineering",
  ACCOUNTANT: "Finance & Accounts",
  INVENTORY_MANAGER: "Procurement & Inventory",
  CRM_MANAGER: "Sales & CRM",
  TELECALLER: "Sales & CRM",
  SALES_EXECUTIVE: "Sales & CRM",
  HR: "Human Resources",
  WORKER: "Site Operations",
  SUB_CONTRACTOR: "Contracting",
};

export function defaultDesignationForRole(role?: string | null): string {
  const key = (role || "").toUpperCase();
  return ROLE_TO_DESIGNATION[key] || "Team Member";
}

export function defaultDepartmentForRole(role?: string | null): string {
  const key = (role || "").toUpperCase();
  return ROLE_TO_DEPARTMENT[key] || "Operations";
}

export function isRolePayrollEligibleByDefault(role?: string | null, employmentType?: string | null): boolean {
  const empType = (employmentType || "").toUpperCase();
  if (["OWNER", "CONSULTANT", "NON_PAYROLL"].includes(empType)) {
    return false;
  }
  const key = (role || "").toUpperCase();
  if (["BUILDER", "ADMIN", "SUB_CONTRACTOR"].includes(key)) {
    return false;
  }
  return true;
}

function parseNonNegativeSalary(val?: number | string | null): number | undefined {
  if (val === undefined || val === null || val === "") return undefined;
  const parsed = Number(val);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return Math.round((parsed + Number.EPSILON) * 100) / 100;
}

async function markNonPayrollOptOut(db: any, companyId: string, userId: string, optedOut: boolean) {
  try {
    const existing = await db.companySetting.findUnique({
      where: { company_id_key: { company_id: companyId, key: "HRM_NON_PAYROLL_USER_IDS" } },
    });
    const list: string[] = existing?.value ? JSON.parse(existing.value) : [];
    const set = new Set(Array.isArray(list) ? list : []);
    if (optedOut) set.add(userId);
    else set.delete(userId);
    const serialized = JSON.stringify(Array.from(set));
    await db.companySetting.upsert({
      where: { company_id_key: { company_id: companyId, key: "HRM_NON_PAYROLL_USER_IDS" } },
      update: { value: serialized },
      create: {
        company_id: companyId,
        key: "HRM_NON_PAYROLL_USER_IDS",
        value: serialized,
        description: "Users explicitly opted out of HRM payroll generation",
      },
    });
  } catch {
    // Non-fatal preference persistence
  }
}

/**
 * Atomically creates or updates a linked HrmEmployee profile for an ERP or CRM user.
 * Prevents duplicates by matching user_id first, then case-insensitive email within company.
 */
export async function syncUserToHrmEmployee(
  db: any,
  params: {
    companyId?: string | null;
    userId: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    role?: string | null;
    sourceSystem: "ERP" | "CRM";
    projectIds?: string[] | null;
    employment?: EmploymentInput;
  }
) {
  const { companyId, userId, name, role, sourceSystem, projectIds, employment } = params;
  if (!companyId || !userId) return null;

  const cleanEmail = params.email ? params.email.trim().toLowerCase() : null;
  const cleanPhone = params.phone ? params.phone.trim() : null;
  const empType = (employment?.employment_type || (role === "BUILDER" ? "OWNER" : "FULL_TIME")).toUpperCase();
  const explicitEligible =
    employment?.payroll_eligible !== undefined && employment?.payroll_eligible !== null
      ? Boolean(employment.payroll_eligible)
      : undefined;
  const payrollEligible =
    explicitEligible !== undefined ? explicitEligible : isRolePayrollEligibleByDefault(role, empType);

  const parsedSalary =
    parseNonNegativeSalary(employment?.monthly_salary) ?? parseNonNegativeSalary(employment?.salary_amount);

  const assignedProjectId =
    employment?.assigned_project_id || (projectIds && projectIds.length > 0 ? projectIds[0] : null);

  // Match existing HRM employee strictly inside the same company
  let existing = await db.hrmEmployee.findFirst({
    where: {
      company_id: companyId,
      OR: [
        { user_id: userId },
        ...(cleanEmail ? [{ email: { equals: cleanEmail, mode: "insensitive" } }] : []),
      ],
    },
  });

  if (!existing && cleanPhone) {
    existing = await db.hrmEmployee.findFirst({
      where: {
        company_id: companyId,
        user_id: null,
        phone: cleanPhone,
      },
    });
  }

  // If account is flagged non-payroll and has no existing HRM profile, record opt-out & do not invent payroll rows
  if (!existing && !payrollEligible) {
    await markNonPayrollOptOut(db, companyId, userId, true);
    return null;
  }
  if (explicitEligible === true) {
    await markNonPayrollOptOut(db, companyId, userId, false);
  }

  const resolvedDesignation = employment?.designation?.trim() || defaultDesignationForRole(role);
  const resolvedDepartment = employment?.department?.trim() || defaultDepartmentForRole(role);
  const resolvedFrequency = (employment?.salary_frequency || "MONTHLY").toUpperCase();
  const joiningDate = employment?.joining_date ? new Date(employment.joining_date) : new Date();

  if (existing) {
    const nextSource =
      existing.source_system && existing.source_system !== sourceSystem && existing.source_system !== "HRM"
        ? "BOTH"
        : existing.source_system === "HRM"
        ? sourceSystem
        : existing.source_system || sourceSystem;

    const updateData: any = {
      user_id: existing.user_id || userId,
      name: name.trim(),
      status: "ACTIVE",
      source_system: nextSource,
    };

    if (cleanEmail) updateData.email = cleanEmail;
    if (cleanPhone) updateData.phone = cleanPhone;
    if (employment?.designation?.trim()) updateData.designation = employment.designation.trim();
    else if (!existing.designation) updateData.designation = resolvedDesignation;
    if (employment?.department?.trim()) updateData.department = employment.department.trim();
    else if (!existing.department) updateData.department = resolvedDepartment;
    if (employment?.employment_type) updateData.employment_type = empType;
    if (employment?.salary_frequency) updateData.salary_frequency = resolvedFrequency;
    if (employment?.joining_date) updateData.joining_date = new Date(employment.joining_date);
    if (assignedProjectId) updateData.assigned_project_id = assignedProjectId;
    if (explicitEligible !== undefined) updateData.payroll_eligible = explicitEligible;
    if (parsedSalary !== undefined) updateData.monthly_salary = parsedSalary;
    if (employment?.notes !== undefined) updateData.notes = employment.notes;

    return db.hrmEmployee.update({
      where: { id: existing.id },
      data: updateData,
    });
  }

  return db.hrmEmployee.create({
    data: {
      company_id: companyId,
      user_id: userId,
      name: name.trim(),
      email: cleanEmail,
      phone: cleanPhone,
      designation: resolvedDesignation,
      department: resolvedDepartment,
      joining_date: isNaN(joiningDate.getTime()) ? new Date() : joiningDate,
      employment_type: empType,
      salary_frequency: resolvedFrequency,
      monthly_salary: parsedSalary ?? 0,
      assigned_project_id: assignedProjectId,
      payroll_eligible: payrollEligible,
      source_system: sourceSystem,
      notes: employment?.notes || null,
      status: "ACTIVE",
    },
  });
}

/**
 * Deactivates a user's HRM record without deleting historical payroll, attendance, or leave data.
 */
export async function deactivateHrmEmployeeForUser(db: any, companyId: string, userId: string) {
  if (!companyId || !userId) return;
  await db.hrmEmployee.updateMany({
    where: { company_id: companyId, user_id: userId },
    data: { status: "INACTIVE" },
  });
}

export async function reactivateHrmEmployeeForUser(db: any, companyId: string, userId: string) {
  if (!companyId || !userId) return;
  await db.hrmEmployee.updateMany({
    where: { company_id: companyId, user_id: userId },
    data: { status: "ACTIVE" },
  });
}

/**
 * Safely syncs existing ERP & CRM company members into HRM without duplicating existing profiles.
 */
export async function syncCompanyTeamToHrm(companyId: string) {
  const nonPayrollIds = new Set(
    await getCompanySettingJson<string[]>(companyId, "HRM_NON_PAYROLL_USER_IDS", [])
  );

  const memberships = await prisma.companyMembership.findMany({
    where: { company_id: companyId, status: "ACTIVE" },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          is_active: true,
          created_at: true,
          project_assignments: {
            where: { company_id: companyId },
            select: { project_id: true },
          },
        },
      },
    },
  });

  let createdCount = 0;
  let linkedCount = 0;
  let skippedCount = 0;

  for (const m of memberships) {
    if (!m.user || !m.user.is_active) continue;

    if (nonPayrollIds.has(m.user.id)) {
      skippedCount++;
      continue;
    }

    const roles = m.roles || [m.user.role];
    const isCrmRole = roles.includes("CRM_MANAGER") || roles.includes("TELECALLER") || roles.includes("SALES_EXECUTIVE");
    const primaryRole =
      roles.find((r) => !["BUILDER", "ADMIN"].includes(r)) || m.user.role;

    if (!isRolePayrollEligibleByDefault(primaryRole)) {
      skippedCount++;
      continue;
    }

    const before = await prisma.hrmEmployee.findFirst({
      where: {
        company_id: companyId,
        OR: [
          { user_id: m.user.id },
          ...(m.user.email ? [{ email: { equals: m.user.email.toLowerCase(), mode: "insensitive" as const } }] : []),
        ],
      },
      select: { id: true, user_id: true },
    });

    await syncUserToHrmEmployee(prisma, {
      companyId,
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
      phone: m.user.phone,
      role: primaryRole,
      sourceSystem: isCrmRole ? "CRM" : "ERP",
      projectIds: m.user.project_assignments.map((p) => p.project_id),
      employment: { joining_date: m.user.created_at },
    });

    if (!before) createdCount++;
    else if (!before.user_id) linkedCount++;
  }

  return { created: createdCount, linked: linkedCount, skipped: skippedCount };
}

export async function getHrmSettings(companyId: string): Promise<HrmOrganizationSettings> {
  const val = await getCompanySettingJson<Partial<HrmOrganizationSettings> | null>(
    companyId,
    "HRM_SETTINGS",
    null
  );

  if (!val || typeof val !== "object") {
    return { ...DEFAULT_HRM_SETTINGS };
  }

  return {
    ...DEFAULT_HRM_SETTINGS,
    ...val,
    attendance_requires_manual_checkin: true,
  };
}

export async function updateHrmSettings(
  companyId: string,
  input: Partial<HrmOrganizationSettings>
): Promise<HrmOrganizationSettings> {
  const current = await getHrmSettings(companyId);

  const sanitized: HrmOrganizationSettings = {
    expected_checkin_time: input.expected_checkin_time || current.expected_checkin_time,
    expected_checkout_time: input.expected_checkout_time || current.expected_checkout_time,
    grace_period_minutes:
      input.grace_period_minutes !== undefined
        ? Math.max(0, Math.min(180, Number(input.grace_period_minutes) || 0))
        : current.grace_period_minutes,
    working_days: Array.isArray(input.working_days) && input.working_days.length > 0 ? input.working_days : current.working_days,
    weekly_holidays: Array.isArray(input.weekly_holidays) ? input.weekly_holidays : current.weekly_holidays,
    salary_cycle:
      input.salary_cycle && ["MONTHLY", "BIWEEKLY", "WEEKLY"].includes(input.salary_cycle)
        ? input.salary_cycle
        : current.salary_cycle,
    salary_payday:
      input.salary_payday !== undefined
        ? Math.max(1, Math.min(28, Number(input.salary_payday) || 5))
        : current.salary_payday,
    default_currency: (input.default_currency || current.default_currency || "INR").toUpperCase(),
    currency_symbol: input.currency_symbol || current.currency_symbol || "₹",
    attendance_requires_manual_checkin: true,
  };

  await setCompanySettingJson(companyId, "HRM_SETTINGS", sanitized, "Organization HRM schedule and payroll settings");

  return sanitized;
}
