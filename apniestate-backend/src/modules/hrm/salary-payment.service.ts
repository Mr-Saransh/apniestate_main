import { prisma } from "@/lib/prisma";
import { mailerService, type EmailDispatchOptions } from "@/modules/auth/mailer.service";
import { generateSalarySlipPdfBuffer } from "@/modules/documents/salary-slip-pdf";
import {
  buildBaseTemplateForCompany,
  sanitizeTemplateConfig,
  type UnifiedDocumentTemplateConfig,
} from "@/modules/documents/unified-document.service";
import { getHrmSettings } from "@/modules/hrm/hrm-sync.service";

function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function fmtCurrency(amount: number, symbol = "₹") {
  return `${symbol}${(Number(amount) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export interface MarkSalaryPaidInput {
  paid_at?: string;
  payment_method?: "BANK_TRANSFER" | "UPI" | "CASH" | "CHEQUE" | "OTHER";
  transaction_reference?: string;
  notes?: string;
  template_config?: Partial<UnifiedDocumentTemplateConfig>;
  transportOverride?: EmailDispatchOptions["transportOverride"];
}

export function buildSalarySlipPayload(
  salary: any,
  employee: any,
  slipNumber: string,
  paidDate: Date,
  paymentMethod: string,
  transactionRef: string | null,
  currencySymbol = "₹"
) {
  const baseSalary = round2(salary.monthly_salary || 0);
  const allowances = round2(salary.allowances || 0);
  const deduction = round2(salary.deduction || 0);
  const advance = round2(salary.advance || 0);
  const netPayable = round2(Math.max(0, baseSalary + allowances - deduction - advance));

  return {
    docNumber: slipNumber,
    issueDate: paidDate.toLocaleDateString("en-IN"),
    statusBadge: "PAID",
    partyTitle: "Employee Details",
    partyName: employee.name,
    partyDetails: [
      employee.designation ? `Designation: ${employee.designation}` : "",
      employee.department ? `Department: ${employee.department}` : "",
      employee.email ? `Email: ${employee.email}` : "",
      employee.phone ? `Phone: ${employee.phone}` : "",
    ].filter(Boolean),
    metaFields: [
      { label: "Salary Period", value: salary.payroll_month },
      { label: "Payment Date", value: paidDate.toLocaleDateString("en-IN") },
      { label: "Payment Method", value: paymentMethod.replace(/_/g, " ") },
      ...(transactionRef ? [{ label: "Transaction Ref", value: transactionRef }] : []),
    ],
    verifiedRows: [
      ["Base Salary", "Earning", fmtCurrency(baseSalary, currencySymbol)],
      ...(allowances > 0 ? [["Allowances / Bonus", "Earning", fmtCurrency(allowances, currencySymbol)]] : []),
      ...(deduction > 0 ? [["Deductions", "Deduction", `- ${fmtCurrency(deduction, currencySymbol)}`]] : []),
      ...(advance > 0 ? [["Advance Recovery", "Recovery", `- ${fmtCurrency(advance, currencySymbol)}`]] : []),
    ],
    totals: [
      { label: "Gross Earnings", value: fmtCurrency(baseSalary + allowances, currencySymbol) },
      { label: "Total Deductions", value: fmtCurrency(deduction + advance, currencySymbol) },
      { label: "Net Payable Salary", value: fmtCurrency(netPayable, currencySymbol), emphasis: true },
    ],
    currencySymbol,
  };
}

/**
 * Idempotently marks an unpaid HrmSalary as PAID, creates an immutable finalized DocumentSnapshot,
 * logs an ActivityLog entry, generates the PDF salary slip, and emails it to the employee.
 * Email failure NEVER rolls back payment confirmation.
 */
export async function markSalaryAsPaid(
  companyId: string,
  salaryId: string,
  actorUserId: string,
  input: MarkSalaryPaidInput
) {
  const [hrmSettings, baseTemplate] = await Promise.all([
    getHrmSettings(companyId),
    buildBaseTemplateForCompany(companyId, "SALARY_SLIP"),
  ]);

  const paidDate = input.paid_at ? new Date(input.paid_at) : new Date();
  const validPaidDate = isNaN(paidDate.getTime()) ? new Date() : paidDate;
  const paymentMethod = input.payment_method || "BANK_TRANSFER";
  const transactionRef = input.transaction_reference?.trim() || null;

  // Step 1: Atomic DB transition (idempotent protection against double clicks)
  const txResult = await prisma.$transaction(async (tx) => {
    const salary = await tx.hrmSalary.findFirst({
      where: { id: salaryId, company_id: companyId },
      include: {
        employee: {
          include: {
            user: { select: { id: true, email: true } },
          },
        },
        company: { select: { id: true, name: true } },
      },
    });

    if (!salary) {
      throw new Error("NOT_FOUND: Salary record not found in your organization.");
    }

    if (salary.payment_status === "PAID") {
      throw new Error("ALREADY_PAID: This salary record has already been marked as paid.");
    }

    const baseSalary = round2(salary.monthly_salary || 0);
    const allowances = round2(salary.allowances || 0);
    const deduction = round2(salary.deduction || 0);
    const advance = round2(salary.advance || 0);
    const finalPayable = round2(Math.max(0, baseSalary + allowances - deduction - advance));

    const slipNumber =
      salary.slip_number || `SLIP-${salary.payroll_month}-${salary.id.slice(-5).toUpperCase()}`;

    const mergedConfig = sanitizeTemplateConfig(input.template_config || {}, baseTemplate);
    const verifiedPayload = buildSalarySlipPayload(
      { ...salary, monthly_salary: baseSalary, allowances, deduction, advance },
      salary.employee,
      slipNumber,
      validPaidDate,
      paymentMethod,
      transactionRef,
      hrmSettings.currency_symbol || "₹"
    );

    const snapshot = await tx.documentSnapshot.upsert({
      where: {
        uq_doc_snapshot_company_doc_entity: {
          company_id: companyId,
          doc_type: "SALARY_SLIP",
          entity_id: salaryId,
        },
      },
      update: {
        doc_number: slipNumber,
        title: `Salary Slip — ${salary.employee.name} (${salary.payroll_month})`,
        payload: verifiedPayload as any,
        template_config: mergedConfig as any,
        is_finalized: true,
        updated_by: actorUserId,
      },
      create: {
        company_id: companyId,
        doc_type: "SALARY_SLIP",
        entity_id: salaryId,
        doc_number: slipNumber,
        title: `Salary Slip — ${salary.employee.name} (${salary.payroll_month})`,
        payload: verifiedPayload as any,
        template_config: mergedConfig as any,
        is_finalized: true,
        created_by: actorUserId,
        updated_by: actorUserId,
      },
    });

    const updatedSalary = await tx.hrmSalary.update({
      where: { id: salaryId },
      data: {
        final_payable: finalPayable,
        payment_status: "PAID",
        paid_at: validPaidDate,
        payment_method: paymentMethod,
        transaction_reference: transactionRef,
        paid_by: actorUserId,
        slip_number: slipNumber,
        document_snapshot_id: snapshot.id,
        slip_email_status: "PENDING",
        slip_email_error: null,
        notes: input.notes !== undefined ? input.notes?.trim() || null : salary.notes,
      },
      include: {
        employee: {
          select: {
            id: true,
            name: true,
            email: true,
            designation: true,
            department: true,
            phone: true,
            status: true,
            monthly_salary: true,
            payroll_eligible: true,
          },
        },
      },
    });

    await tx.activityLog.create({
      data: {
        company_id: companyId,
        user_id: actorUserId,
        entity_type: "HRM_SALARY",
        entity_id: salaryId,
        action: "MARK_PAID",
        metadata: {
          employee_id: salary.employee_id,
          employee_name: salary.employee.name,
          payroll_month: salary.payroll_month,
          final_payable: finalPayable,
          payment_method: paymentMethod,
          transaction_reference: transactionRef,
          slip_number: slipNumber,
        },
      },
    });

    const recipientEmail = (salary.employee.email || salary.employee.user?.email || "").trim().toLowerCase();

    return {
      updatedSalary,
      slipNumber,
      verifiedPayload,
      mergedConfig,
      recipientEmail,
      companyName: salary.company?.name || mergedConfig.companyName || "Organization",
      finalPayable,
    };
  });

  // Step 2: Independent Email Delivery (after payment confirmation is committed)
  let emailStatus: "SENT" | "FAILED" | "EXCLUDED" = "FAILED";
  let emailError: string | null = null;
  let emailSentAt: Date | null = null;

  if (!txResult.recipientEmail || !txResult.recipientEmail.includes("@")) {
    emailStatus = "FAILED";
    emailError = "Employee email address is missing on their HRM profile.";
  } else {
    try {
      const pdfBuffer = await generateSalarySlipPdfBuffer({
        payload: txResult.verifiedPayload,
        templateConfig: txResult.mergedConfig,
      });

      const sendRes = await mailerService.sendSalarySlipEmail({
        to: txResult.recipientEmail,
        companyId,
        companyName: txResult.companyName,
        employeeName: txResult.updatedSalary.employee.name,
        payrollMonth: txResult.updatedSalary.payroll_month,
        netPayFormatted: fmtCurrency(txResult.finalPayable, hrmSettings.currency_symbol || "₹"),
        slipNumber: txResult.slipNumber,
        salaryId,
        pdfBuffer,
        idempotencyKey: `salary_slip:${salaryId}:initial`,
        transportOverride: input.transportOverride,
      });

      if (sendRes.ok) {
        emailStatus = "SENT";
        emailSentAt = new Date();
      } else if (sendRes.status === "EXCLUDED") {
        emailStatus = "EXCLUDED";
        emailError = sendRes.error || "Recipient excluded centrally";
      } else {
        emailStatus = "FAILED";
        emailError = sendRes.error || "SMTP delivery failed";
      }
    } catch (err: any) {
      emailStatus = "FAILED";
      emailError = err?.message || "Failed to generate or email salary slip PDF";
    }
  }

  const finalRecord = await prisma.hrmSalary.update({
    where: { id: salaryId },
    data: {
      slip_email_status: emailStatus,
      slip_email_sent_at: emailSentAt,
      slip_email_error: emailError,
    },
    include: {
      employee: {
        select: {
          id: true,
          name: true,
          email: true,
          designation: true,
          department: true,
          phone: true,
          status: true,
          monthly_salary: true,
          payroll_eligible: true,
        },
      },
    },
  });

  return finalRecord;
}

/**
 * Safely retries delivering the salary slip PDF for an already-PAID salary record
 * using its frozen DocumentSnapshot.
 */
export async function retrySalarySlipEmail(
  companyId: string,
  salaryId: string,
  actorUserId: string,
  transportOverride?: EmailDispatchOptions["transportOverride"]
) {
  const salary = await prisma.hrmSalary.findFirst({
    where: { id: salaryId, company_id: companyId },
    include: {
      employee: {
        include: { user: { select: { email: true } } },
      },
      company: { select: { name: true } },
      document_snapshot: true,
    },
  });

  if (!salary) {
    throw new Error("NOT_FOUND: Salary record not found.");
  }
  if (salary.payment_status !== "PAID") {
    throw new Error("BAD_STATE: Cannot send slip before salary is marked as PAID.");
  }
  if (salary.slip_email_status === "SENT") {
    throw new Error("ALREADY_SENT: Salary slip email was already delivered.");
  }

  const recipientEmail = (salary.employee.email || salary.employee.user?.email || "").trim().toLowerCase();
  if (!recipientEmail || !recipientEmail.includes("@")) {
    await prisma.hrmSalary.update({
      where: { id: salaryId },
      data: {
        slip_email_status: "FAILED",
        slip_email_error: "Employee email address is missing on their HRM profile.",
      },
    });
    throw new Error("MISSING_EMAIL: Employee does not have a valid email address in HRM.");
  }

  const hrmSettings = await getHrmSettings(companyId);
  const slipNumber = salary.slip_number || `SLIP-${salary.payroll_month}-${salary.id.slice(-5).toUpperCase()}`;

  const snapshotPayload = (salary.document_snapshot?.payload as any) || buildSalarySlipPayload(
    salary,
    salary.employee,
    slipNumber,
    salary.paid_at || new Date(),
    salary.payment_method || "BANK_TRANSFER",
    salary.transaction_reference || null,
    hrmSettings.currency_symbol || "₹"
  );
  const snapshotConfig =
    (salary.document_snapshot?.template_config as unknown as UnifiedDocumentTemplateConfig) ||
    (await buildBaseTemplateForCompany(companyId, "SALARY_SLIP"));

  const pdfBuffer = await generateSalarySlipPdfBuffer({
    payload: snapshotPayload,
    templateConfig: snapshotConfig,
  });

  const retryAttemptKey = `salary_slip:${salaryId}:retry:${Date.now()}`;
  const sendRes = await mailerService.sendSalarySlipEmail({
    to: recipientEmail,
    companyId,
    companyName: salary.company?.name || snapshotConfig.companyName || "Organization",
    employeeName: salary.employee.name,
    payrollMonth: salary.payroll_month,
    netPayFormatted: fmtCurrency(salary.final_payable, hrmSettings.currency_symbol || "₹"),
    slipNumber,
    salaryId,
    pdfBuffer,
    idempotencyKey: retryAttemptKey,
    transportOverride,
  });

  const nextStatus = sendRes.ok ? "SENT" : sendRes.status === "EXCLUDED" ? "EXCLUDED" : "FAILED";
  const updated = await prisma.hrmSalary.update({
    where: { id: salaryId },
    data: {
      slip_email_status: nextStatus,
      slip_email_sent_at: sendRes.ok ? new Date() : salary.slip_email_sent_at,
      slip_email_error: sendRes.ok ? null : sendRes.error || "Retry delivery failed",
    },
    include: {
      employee: {
        select: {
          id: true,
          name: true,
          email: true,
          designation: true,
          department: true,
          phone: true,
          status: true,
          monthly_salary: true,
          payroll_eligible: true,
        },
      },
    },
  });

  await prisma.activityLog.create({
    data: {
      company_id: companyId,
      user_id: actorUserId,
      entity_type: "HRM_SALARY",
      entity_id: salaryId,
      action: "RETRY_SLIP_EMAIL",
      metadata: {
        recipient: recipientEmail,
        status: nextStatus,
        error: sendRes.error || null,
      },
    },
  });

  return updated;
}
