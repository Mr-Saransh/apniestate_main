import { z } from "zod";

export const CreateHrmEmployeeSchema = z.object({
  name: z.string().min(1, "Full Name is required").trim(),
  email: z.string().email("Valid email address is required").optional().nullable().or(z.literal("")),
  phone: z.string().optional().nullable().refine((val) => {
    if (!val || val.trim() === "") return true;
    const clean = val.replace(/[\s\-\+\(\)]/g, "");
    return clean.length >= 10 && clean.length <= 15;
  }, "Please enter a valid phone number (at least 10 digits)"),
  designation: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
  joining_date: z.string().min(1, "Joining date is required"),
  employment_type: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "CONSULTANT", "OWNER", "NON_PAYROLL"]).default("FULL_TIME"),
  salary_frequency: z.enum(["MONTHLY", "WEEKLY", "DAILY", "CONTRACT"]).default("MONTHLY"),
  monthly_salary: z.coerce.number().min(0, "Monthly salary must be a non-negative amount"),
  assigned_project_id: z.string().optional().nullable(),
  payroll_eligible: z.boolean().default(true),
  notes: z.string().optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

export const UpdateHrmEmployeeSchema = z.object({
  name: z.string().min(1, "Full Name is required").trim().optional(),
  email: z.string().email("Valid email address is required").optional().nullable().or(z.literal("")),
  phone: z.string().optional().nullable().refine((val) => {
    if (!val || val.trim() === "") return true;
    const clean = val.replace(/[\s\-\+\(\)]/g, "");
    return clean.length >= 10 && clean.length <= 15;
  }, "Please enter a valid phone number (at least 10 digits)"),
  designation: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
  joining_date: z.string().optional(),
  employment_type: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "CONSULTANT", "OWNER", "NON_PAYROLL"]).optional(),
  salary_frequency: z.enum(["MONTHLY", "WEEKLY", "DAILY", "CONTRACT"]).optional(),
  monthly_salary: z.coerce.number().min(0, "Monthly salary must be a non-negative amount").optional(),
  assigned_project_id: z.string().optional().nullable(),
  payroll_eligible: z.boolean().optional(),
  notes: z.string().optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export const MarkAttendanceSchema = z.object({
  employee_id: z.string().min(1, "Employee is required"),
  date: z.string().min(1, "Date is required"),
  status: z.enum(["PRESENT", "ABSENT", "HALF_DAY"]),
  notes: z.string().optional().nullable(),
});

export const UpdateAttendanceSchema = z.object({
  status: z.enum(["PRESENT", "ABSENT", "HALF_DAY"]).optional(),
  notes: z.string().optional().nullable(),
});

export const CreateLeaveSchema = z.object({
  employee_id: z.string().min(1, "Employee is required"),
  leave_date: z.string().min(1, "Leave date is required"),
  leave_type: z.enum(["Casual Leave", "Sick Leave", "Other"]).default("Casual Leave"),
  reason: z.string().optional().nullable(),
});

export const UpdateLeaveStatusSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED", "PENDING"]),
});

export const CreateSalarySchema = z.object({
  employee_id: z.string().min(1, "Employee is required"),
  payroll_month: z.string().regex(/^\d{4}-\d{2}$/, "Payroll month must be in YYYY-MM format"),
  monthly_salary: z.coerce.number().min(0, "Monthly salary must be a non-negative amount").optional(),
  allowances: z.coerce.number().min(0, "Allowances must be non-negative").default(0),
  deduction: z.coerce.number().min(0, "Deduction must be non-negative").default(0),
  advance: z.coerce.number().min(0, "Advance recovery must be non-negative").default(0),
  payment_status: z.enum(["PAID", "PENDING"]).default("PENDING"),
  notes: z.string().optional().nullable(),
});

export const UpdateSalarySchema = z.object({
  monthly_salary: z.coerce.number().min(0, "Monthly salary must be a non-negative amount").optional(),
  allowances: z.coerce.number().min(0, "Allowances must be non-negative").optional(),
  deduction: z.coerce.number().min(0, "Deduction must be non-negative").optional(),
  advance: z.coerce.number().min(0, "Advance recovery must be non-negative").optional(),
  payment_status: z.enum(["PAID", "PENDING"]).optional(),
  notes: z.string().optional().nullable(),
});
