import { prisma } from "../../lib/prisma";
import {
  CreateHrmEmployeeSchema,
  UpdateHrmEmployeeSchema,
  MarkAttendanceSchema,
  UpdateAttendanceSchema,
  CreateLeaveSchema,
  UpdateLeaveStatusSchema,
  CreateSalarySchema,
  UpdateSalarySchema,
} from "./hrm.schema";
import { z } from "zod";

// Helper to round currency to 2 decimal places
function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

// ─── EMPLOYEES ──────────────────────────────────────────

export async function getHrmEmployees(
  companyId: string,
  options?: { search?: string; status?: string }
) {
  const where: any = { company_id: companyId };

  if (options?.status && options.status !== "ALL") {
    where.status = options.status;
  }

  if (options?.search && options.search.trim() !== "") {
    const q = options.search.trim();
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { phone: { contains: q, mode: "insensitive" } },
      { designation: { contains: q, mode: "insensitive" } },
    ];
  }

  return prisma.hrmEmployee.findMany({
    where,
    orderBy: { created_at: "desc" },
  });
}

export async function getHrmEmployeeById(companyId: string, id: string) {
  const employee = await prisma.hrmEmployee.findFirst({
    where: { id, company_id: companyId },
    include: {
      attendances: {
        orderBy: { date: "desc" },
        take: 31,
      },
      leaves: {
        orderBy: { leave_date: "desc" },
      },
      salaries: {
        orderBy: { payroll_month: "desc" },
      },
    },
  });

  return employee;
}

export async function createHrmEmployee(
  companyId: string,
  data: z.infer<typeof CreateHrmEmployeeSchema>
) {
  const joiningDate = new Date(data.joining_date);

  return prisma.hrmEmployee.create({
    data: {
      company_id: companyId,
      name: data.name.trim(),
      phone: data.phone?.trim() || null,
      designation: data.designation?.trim() || null,
      joining_date: joiningDate,
      monthly_salary: round2(data.monthly_salary),
      status: data.status || "ACTIVE",
    },
  });
}

export async function updateHrmEmployee(
  companyId: string,
  id: string,
  data: z.infer<typeof UpdateHrmEmployeeSchema>
) {
  const existing = await prisma.hrmEmployee.findFirst({
    where: { id, company_id: companyId },
  });
  if (!existing) return null;

  const updateData: any = {};
  if (data.name !== undefined) updateData.name = data.name.trim();
  if (data.phone !== undefined) updateData.phone = data.phone?.trim() || null;
  if (data.designation !== undefined) updateData.designation = data.designation?.trim() || null;
  if (data.joining_date !== undefined) updateData.joining_date = new Date(data.joining_date);
  if (data.monthly_salary !== undefined) updateData.monthly_salary = round2(data.monthly_salary);
  if (data.status !== undefined) updateData.status = data.status;

  return prisma.hrmEmployee.update({
    where: { id },
    data: updateData,
  });
}

export async function deleteHrmEmployee(companyId: string, id: string) {
  const existing = await prisma.hrmEmployee.findFirst({
    where: { id, company_id: companyId },
  });
  if (!existing) return null;

  return prisma.hrmEmployee.delete({
    where: { id },
  });
}

// ─── ATTENDANCE ─────────────────────────────────────────

export async function getHrmAttendances(
  companyId: string,
  options?: { date?: string; month?: string; employee_id?: string }
) {
  const where: any = { company_id: companyId };

  if (options?.employee_id && options.employee_id !== "ALL") {
    where.employee_id = options.employee_id;
  }

  if (options?.date) {
    // date format: YYYY-MM-DD
    const [y, m, d] = options.date.split("-").map((v) => parseInt(v, 10));
    const startOfDay = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
    const endOfDay = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
    where.date = {
      gte: startOfDay,
      lte: endOfDay,
    };
  } else if (options?.month) {
    // month format: YYYY-MM
    const [yearStr, monthStr] = options.month.split("-");
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

    where.date = {
      gte: startDate,
      lte: endDate,
    };
  }

  const attendances = await prisma.hrmAttendance.findMany({
    where,
    include: {
      employee: {
        select: {
          id: true,
          name: true,
          designation: true,
          phone: true,
          status: true,
        },
      },
    },
    orderBy: { date: "desc" },
  });

  // Calculate totals
  let presentDays = 0;
  let absentDays = 0;
  let halfDays = 0;

  for (const att of attendances) {
    if (att.status === "PRESENT") presentDays++;
    else if (att.status === "ABSENT") absentDays++;
    else if (att.status === "HALF_DAY") halfDays++;
  }

  return {
    attendances,
    totals: {
      presentDays,
      absentDays,
      halfDays,
      totalRecords: attendances.length,
    },
  };
}

export async function markHrmAttendance(
  companyId: string,
  data: z.infer<typeof MarkAttendanceSchema>
) {
  // Check employee belongs to company
  const employee = await prisma.hrmEmployee.findFirst({
    where: { id: data.employee_id, company_id: companyId },
  });
  if (!employee) {
    throw new Error("Employee not found in your company");
  }

  const attDate = new Date(data.date);

  // Check duplicate
  const existing = await prisma.hrmAttendance.findFirst({
    where: {
      employee_id: data.employee_id,
      date: attDate,
    },
  });

  if (existing) {
    throw new Error(
      `Attendance for ${employee.name} on ${data.date} is already marked as ${existing.status}. Please edit the existing entry instead.`
    );
  }

  return prisma.hrmAttendance.create({
    data: {
      company_id: companyId,
      employee_id: data.employee_id,
      date: attDate,
      status: data.status,
      notes: data.notes?.trim() || null,
    },
    include: {
      employee: {
        select: { id: true, name: true, designation: true },
      },
    },
  });
}

export async function updateHrmAttendance(
  companyId: string,
  id: string,
  data: z.infer<typeof UpdateAttendanceSchema>
) {
  const existing = await prisma.hrmAttendance.findFirst({
    where: { id, company_id: companyId },
  });
  if (!existing) return null;

  const updateData: any = {};
  if (data.status) updateData.status = data.status;
  if (data.notes !== undefined) updateData.notes = data.notes?.trim() || null;

  return prisma.hrmAttendance.update({
    where: { id },
    data: updateData,
    include: {
      employee: {
        select: { id: true, name: true, designation: true },
      },
    },
  });
}

// ─── LEAVE MANAGEMENT ───────────────────────────────────

export async function getHrmLeaves(
  companyId: string,
  options?: {
    employee_id?: string;
    month?: string;
    leave_type?: string;
    status?: string;
  }
) {
  const where: any = { company_id: companyId };

  if (options?.employee_id && options.employee_id !== "ALL") {
    where.employee_id = options.employee_id;
  }

  if (options?.leave_type && options.leave_type !== "ALL") {
    where.leave_type = options.leave_type;
  }

  if (options?.status && options.status !== "ALL") {
    where.status = options.status;
  }

  if (options?.month) {
    const [yearStr, monthStr] = options.month.split("-");
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59, 999);

    where.leave_date = {
      gte: startDate,
      lte: endDate,
    };
  }

  return prisma.hrmLeave.findMany({
    where,
    include: {
      employee: {
        select: {
          id: true,
          name: true,
          designation: true,
          phone: true,
          status: true,
        },
      },
    },
    orderBy: { leave_date: "desc" },
  });
}

export async function createHrmLeave(
  companyId: string,
  data: z.infer<typeof CreateLeaveSchema>
) {
  const employee = await prisma.hrmEmployee.findFirst({
    where: { id: data.employee_id, company_id: companyId },
  });
  if (!employee) {
    throw new Error("Employee not found in your company");
  }

  const leaveDate = new Date(data.leave_date);

  return prisma.hrmLeave.create({
    data: {
      company_id: companyId,
      employee_id: data.employee_id,
      leave_date: leaveDate,
      leave_type: data.leave_type,
      reason: data.reason?.trim() || null,
      status: "PENDING",
    },
    include: {
      employee: {
        select: { id: true, name: true, designation: true },
      },
    },
  });
}

export async function updateHrmLeaveStatus(
  companyId: string,
  id: string,
  status: "APPROVED" | "REJECTED" | "PENDING",
  userId: string
) {
  const existing = await prisma.hrmLeave.findFirst({
    where: { id, company_id: companyId },
  });
  if (!existing) return null;

  return prisma.hrmLeave.update({
    where: { id },
    data: {
      status,
      action_by: userId,
      action_at: new Date(),
    },
    include: {
      employee: {
        select: { id: true, name: true, designation: true },
      },
    },
  });
}

// ─── SALARY MANAGEMENT ──────────────────────────────────

export async function getHrmSalaries(
  companyId: string,
  options?: { payroll_month?: string; employee_id?: string; payment_status?: string }
) {
  const where: any = { company_id: companyId };

  if (options?.employee_id && options.employee_id !== "ALL") {
    where.employee_id = options.employee_id;
  }

  if (options?.payroll_month) {
    where.payroll_month = options.payroll_month;
  }

  if (options?.payment_status && options.payment_status !== "ALL") {
    where.payment_status = options.payment_status;
  }

  return prisma.hrmSalary.findMany({
    where,
    include: {
      employee: {
        select: {
          id: true,
          name: true,
          designation: true,
          phone: true,
          status: true,
          monthly_salary: true,
        },
      },
    },
    orderBy: { created_at: "desc" },
  });
}

export type CreateSalaryInput = {
  employee_id: string;
  payroll_month: string;
  monthly_salary?: number;
  deduction?: number;
  advance?: number;
  payment_status?: "PAID" | "PENDING";
  notes?: string | null;
};

export async function createHrmSalary(
  companyId: string,
  data: CreateSalaryInput
) {
  const employee = await prisma.hrmEmployee.findFirst({
    where: { id: data.employee_id, company_id: companyId },
  });
  if (!employee) {
    throw new Error("Employee not found in your company");
  }

  // Check duplicate for same employee and payroll_month
  const existing = await prisma.hrmSalary.findFirst({
    where: {
      employee_id: data.employee_id,
      payroll_month: data.payroll_month,
    },
  });

  if (existing) {
    throw new Error(
      `Salary record for ${employee.name} for ${data.payroll_month} already exists.`
    );
  }

  const baseSalary = round2(data.monthly_salary ?? employee.monthly_salary);
  const deduction = round2(data.deduction || 0);
  const advance = round2(data.advance || 0); // Advance Recovery
  const finalPayable = round2(Math.max(0, baseSalary - deduction - advance));

  const paymentStatus = data.payment_status || "PENDING";
  const paidAt = paymentStatus === "PAID" ? new Date() : null;

  return prisma.hrmSalary.create({
    data: {
      company_id: companyId,
      employee_id: data.employee_id,
      payroll_month: data.payroll_month,
      monthly_salary: baseSalary,
      deduction,
      advance,
      final_payable: finalPayable,
      payment_status: paymentStatus,
      paid_at: paidAt,
      notes: data.notes?.trim() || null,
    },
    include: {
      employee: {
        select: { id: true, name: true, designation: true },
      },
    },
  });
}

export async function updateHrmSalary(
  companyId: string,
  id: string,
  data: z.infer<typeof UpdateSalarySchema>
) {
  const existing = await prisma.hrmSalary.findFirst({
    where: { id, company_id: companyId },
  });
  if (!existing) return null;

  const baseSalary = data.monthly_salary !== undefined ? round2(data.monthly_salary) : existing.monthly_salary;
  const deduction = data.deduction !== undefined ? round2(data.deduction) : existing.deduction;
  const advance = data.advance !== undefined ? round2(data.advance) : existing.advance;
  const finalPayable = round2(Math.max(0, baseSalary - deduction - advance));

  const updateData: any = {
    monthly_salary: baseSalary,
    deduction,
    advance,
    final_payable: finalPayable,
  };

  if (data.notes !== undefined) {
    updateData.notes = data.notes?.trim() || null;
  }

  if (data.payment_status !== undefined) {
    updateData.payment_status = data.payment_status;
    if (data.payment_status === "PAID" && existing.payment_status !== "PAID") {
      updateData.paid_at = new Date();
    } else if (data.payment_status === "PENDING") {
      updateData.paid_at = null;
    }
  }

  return prisma.hrmSalary.update({
    where: { id },
    data: updateData,
    include: {
      employee: {
        select: { id: true, name: true, designation: true },
      },
    },
  });
}

// ─── SUMMARY STATS ──────────────────────────────────────

export async function getHrmStats(companyId: string) {
  const today = new Date();
  const todayDateOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const currentYear = today.getFullYear();
  const currentMonthNum = today.getMonth() + 1;
  const currentPayrollMonth = `${currentYear}-${String(currentMonthNum).padStart(2, "0")}`;

  const [activeEmployeesCount, presentTodayCount, pendingLeavesCount, pendingSalaries] =
    await Promise.all([
      prisma.hrmEmployee.count({
        where: { company_id: companyId, status: "ACTIVE" },
      }),
      prisma.hrmAttendance.count({
        where: {
          company_id: companyId,
          date: todayDateOnly,
          status: "PRESENT",
        },
      }),
      prisma.hrmLeave.count({
        where: {
          company_id: companyId,
          status: "PENDING",
        },
      }),
      prisma.hrmSalary.findMany({
        where: {
          company_id: companyId,
          payroll_month: currentPayrollMonth,
          payment_status: "PENDING",
        },
        select: { final_payable: true },
      }),
    ]);

  const pendingSalariesCount = pendingSalaries.length;
  const pendingSalariesAmount = pendingSalaries.reduce((sum, s) => sum + s.final_payable, 0);

  return {
    activeEmployees: activeEmployeesCount,
    presentToday: presentTodayCount,
    pendingLeaves: pendingLeavesCount,
    pendingSalariesCount,
    pendingSalariesAmount: round2(pendingSalariesAmount),
    currentPayrollMonth,
  };
}
