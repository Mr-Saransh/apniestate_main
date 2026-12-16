import "dotenv/config";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import {
  assertProjectAccess,
  assertExpenseMutationAccess,
  getOrgExpenseSummaryForBuilder,
} from "../src/modules/finance/expense-auth";
import { createExpense } from "../src/modules/finance/finance.service";
import { createUser, deleteUser } from "../src/modules/users/users.service";
import {
  syncUserToHrmEmployee,
  syncCompanyTeamToHrm,
  getHrmSettings,
  updateHrmSettings,
} from "../src/modules/hrm/hrm-sync.service";
import { createHrmSalary, getHrmEmployees, updateHrmSalary } from "../src/modules/hrm/hrm.service";
import { markSalaryAsPaid, retrySalarySlipEmail } from "../src/modules/hrm/salary-payment.service";
import {
  saveCompanyDocumentTemplate,
  saveDocumentSnapshot,
  getDocumentSnapshot,
  sanitizeTemplateConfig,
  buildBaseTemplateForCompany,
} from "../src/modules/documents/unified-document.service";
import { mailerService } from "../src/modules/auth/mailer.service";
import {
  createCompanyQuotation,
  listCompanyQuotations,
  updateCompanyQuotation,
  deleteCompanyQuotation,
} from "../src/modules/finance/quotations.service";
import {
  buildBuilderWeeklyReportSnapshot,
  runWeeklyBuilderReportsBatch,
  updateBuilderWeeklyPreferences,
} from "../src/modules/reports/weekly-builder-report.service";

async function main() {
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const deliveries: { to: string; subject: string; html: string; attachments?: any[] }[] = [];

  const mockSuccessTransport = {
    async sendMail(mail: any) {
      deliveries.push({
        to: mail.to,
        subject: mail.subject,
        html: mail.html,
        attachments: mail.attachments,
      });
      return { messageId: `mock-${deliveries.length}` };
    },
  };

  const mockFailingTransport = {
    async sendMail() {
      throw new Error("Simulated transient SMTP timeout");
    },
  };

  const createdCompanyIds: string[] = [];
  const createdUserIds: string[] = [];

  try {
    console.log("1. Setting up isolated test organizations & actors...");
    const [companyA, companyB] = await Promise.all([
      prisma.company.create({ data: { name: `Test Alpha Builders ${suffix}` } }),
      prisma.company.create({ data: { name: `Test Beta Infra ${suffix}` } }),
    ]);
    createdCompanyIds.push(companyA.id, companyB.id);

    const builderA = await prisma.user.create({
      data: {
        name: "Builder Alpha",
        email: `buildera_${suffix}@example.test`,
        password_hash: "test_hash",
        role: "BUILDER",
        company_id: companyA.id,
        is_active: true,
        profile_completed: true,
        onboarded: true,
      },
    });
    const builderB = await prisma.user.create({
      data: {
        name: "Builder Beta",
        email: `builderb_${suffix}@example.test`,
        password_hash: "test_hash",
        role: "BUILDER",
        company_id: companyB.id,
        is_active: true,
        profile_completed: true,
        onboarded: true,
      },
    });
    const pmA = await prisma.user.create({
      data: {
        name: "PM Alpha",
        email: `pma_${suffix}@example.test`,
        password_hash: "test_hash",
        role: "PROJECT_MANAGER",
        company_id: companyA.id,
        is_active: true,
        profile_completed: true,
        onboarded: true,
      },
    });
    createdUserIds.push(builderA.id, builderB.id, pmA.id);

    await prisma.companyMembership.createMany({
      data: [
        { user_id: builderA.id, company_id: companyA.id, roles: ["BUILDER"], status: "ACTIVE" },
        { user_id: builderB.id, company_id: companyB.id, roles: ["BUILDER"], status: "ACTIVE" },
        { user_id: pmA.id, company_id: companyA.id, roles: ["PROJECT_MANAGER"], status: "ACTIVE" },
      ],
    });

    const [projA1, projA2, projB1] = await Promise.all([
      prisma.project.create({
        data: {
          name: `Alpha Assigned Project ${suffix}`,
          city: "Pune",
          builder_id: builderA.id,
          manager_id: pmA.id,
          company_id: companyA.id,
          start_date: new Date(),
          budget: 5000000,
        },
      }),
      prisma.project.create({
        data: {
          name: `Alpha Unassigned Project ${suffix}`,
          city: "Mumbai",
          builder_id: builderA.id,
          company_id: companyA.id,
          start_date: new Date(),
          budget: 3000000,
        },
      }),
      prisma.project.create({
        data: {
          name: `Beta Secret Project ${suffix}`,
          city: "Delhi",
          builder_id: builderB.id,
          company_id: companyB.id,
          start_date: new Date(),
          budget: 8000000,
        },
      }),
    ]);

    const payloadBuilderA = { sub: builderA.id, role: "BUILDER", company_id: companyA.id, type: "access" as const };
    const payloadBuilderB = { sub: builderB.id, role: "BUILDER", company_id: companyB.id, type: "access" as const };
    const payloadPmA = { sub: pmA.id, role: "PROJECT_MANAGER", company_id: companyA.id, type: "access" as const };

    // ─── Test 1: Cross-Tenant Isolation & PM vs Builder Expense RBAC ─────────
    console.log("2. Verifying multi-tenant isolation & Expense RBAC...");
    const expA1Pending = await createExpense(
      { amount: 12000, category: "Fuel", description: "Site Diesel", project_id: projA1.id },
      pmA.id,
      companyA.id,
      "PENDING"
    );
    const expA1Approved = await createExpense(
      { amount: 45000, category: "Materials", description: "Cement Batch", project_id: projA1.id },
      builderA.id,
      companyA.id,
      "APPROVED"
    );
    const expA2 = await createExpense(
      { amount: 18500, category: "Tools", description: "Drills A2", project_id: projA2.id },
      builderA.id,
      companyA.id,
      "APPROVED"
    );
    const expB1 = await createExpense(
      { amount: 99999, category: "Other", description: "Beta Only Spend", project_id: projB1.id },
      builderB.id,
      companyB.id,
      "APPROVED"
    );

    assert.equal((await assertProjectAccess(payloadPmA, projA1.id)).ok, true, "PM must access assigned projA1");
    assert.equal((await assertProjectAccess(payloadPmA, projA2.id)).ok, false, "PM must be blocked from unassigned projA2");
    assert.equal((await assertProjectAccess(payloadBuilderB, projA1.id)).ok, false, "Builder B must be blocked from Builder A project");

    // PM cannot view org-wide expenses
    const pmOrgCheck = await getOrgExpenseSummaryForBuilder(payloadPmA, {});
    assert.equal(pmOrgCheck.ok, false, "PM must get 403 on org-wide expense summary");

    // PM cannot modify approved/locked expense or approve own expense
    const pmMutApproved = await assertExpenseMutationAccess(payloadPmA, expA1Approved.id, { amount: 1 });
    assert.equal(pmMutApproved.ok, false, "PM must be blocked from altering approved expense amount");

    const pmMutSelfApprove = await assertExpenseMutationAccess(payloadPmA, expA1Pending.id, { status: "APPROVED" });
    assert.equal(pmMutSelfApprove.ok, false, "PM must not self-approve expenses");

    const pmMutPendingValid = await assertExpenseMutationAccess(payloadPmA, expA1Pending.id, { description: "Diesel Updated" });
    assert.equal(pmMutPendingValid.ok, true, "PM can update own assigned pending expense");

    // Builder A org-wide analytics strictly isolated from Builder B
    const builderAOrg = await getOrgExpenseSummaryForBuilder(payloadBuilderA, {});
    assert.equal(builderAOrg.ok, true);
    if (builderAOrg.ok) {
      assert.equal(builderAOrg.data.summary.total_amount, 12000 + 45000 + 18500, "Builder A sees all company A projects only");
      assert.equal(
        builderAOrg.data.records.some((r) => r.id === expB1.id),
        false,
        "Builder A must NEVER see Builder B expense"
      );
    }

    // ─── Test 2: Centralized admin@gmail.com Exclusion ───────────────────────
    console.log("3. Verifying central admin@gmail.com email exclusion...");
    const exclAdmin = await mailerService.isEmailExcluded("ADMIN@GMAIL.COM");
    assert.equal(exclAdmin.excluded, true, "admin@gmail.com must be centrally excluded case-insensitively");

    const beforeAdminDeliv = deliveries.length;
    const adminMailRes = await mailerService.dispatchEmail({
      to: "admin@gmail.com",
      subject: "Should Never Deliver",
      html: "<p>Test</p>",
      emailType: "SYSTEM",
      companyId: companyA.id,
      transportOverride: mockSuccessTransport,
    });
    assert.equal(adminMailRes.status, "EXCLUDED");
    assert.equal(deliveries.length, beforeAdminDeliv, "No SMTP sendMail call may execute for admin@gmail.com");

    // ─── Test 3: Weekly Builder Report Isolation, Exclusions & Idempotency ──
    console.log("4. Verifying automated weekly builder reports & idempotency...");
    const yesterday = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await prisma.expense.updateMany({
      where: { id: { in: [expA1Pending.id, expA1Approved.id, expA2.id, expB1.id] } },
      data: { date: yesterday },
    });

    const snapA = await buildBuilderWeeklyReportSnapshot(companyA.id, builderA.name, {
      startUtc: new Date(Date.now() - 7 * 86400000),
      endUtc: new Date(),
      label: "Test Week",
      isoWeekKey: `TEST-${suffix}`,
    });
    assert.equal(snapA.projects.totalCount, 2);
    assert.equal(snapA.finance.overallProjectExpenseTotal, 75500);

    // Disable Builder B so we only verify Company A + idempotency safely cleanly
    await updateBuilderWeeklyPreferences(companyB.id, { enabled: false });

    const deliveriesBeforeWeekly = deliveries.length;
    const batch1 = await runWeeklyBuilderReportsBatch({
      forceCompanyId: companyA.id,
      transportOverride: mockSuccessTransport,
    });
    assert.equal(batch1.sent, 1, "Company A builder must receive 1 weekly report");
    assert.equal(deliveries.length - deliveriesBeforeWeekly, 1);
    assert.equal(deliveries[deliveries.length - 1].to, builderA.email);
    assert.ok(!deliveries[deliveries.length - 1].html.includes("Beta Secret Project"), "Report must exclude Builder B data");

    // Second run for same week -> MUST be idempotent (0 new emails)
    const batch2 = await runWeeklyBuilderReportsBatch({
      forceCompanyId: companyA.id,
      transportOverride: mockSuccessTransport,
    });
    assert.equal(batch2.sent, 0, "Repeated weekly run must not send duplicate email");
    assert.equal(batch2.skippedIdempotent, 1, "Repeated weekly run must record idempotent skip");
    assert.equal(deliveries.length - deliveriesBeforeWeekly, 1);

    // ─── Test 4: ERP & CRM Onboarding into HRM + De-duplication + Settings ──
    console.log("5. Verifying ERP/CRM -> HRM auto-onboarding, deduplication & org settings...");
    const erpEng = await createUser(
      {
        name: "Rohan Engineer",
        email: `rohan_${suffix}@example.test`,
        password: "Password123!",
        role: "SITE_SUPERVISOR",
        project_ids: [projA1.id],
      },
      companyA.id,
      builderA.id
    );
    createdUserIds.push(erpEng.id);

    const crmExec = await createUser(
      {
        name: "Sneha Telecaller",
        email: `sneha_${suffix}@example.test`,
        password: "Password123!",
        role: "TELECALLER",
        salary_amount: 32000,
      },
      companyA.id,
      builderA.id
    );
    createdUserIds.push(crmExec.id);

    const consultantNoPayroll = await createUser(
      {
        name: "External Consultant",
        email: `consult_${suffix}@example.test`,
        password: "Password123!",
        role: "PROJECT_MANAGER",
        employment_type: "CONSULTANT",
        payroll_eligible: false,
      },
      companyA.id,
      builderA.id
    );
    createdUserIds.push(consultantNoPayroll.id);

    // Trigger explicit duplicate sync pass -> must NOT create duplicates
    await syncUserToHrmEmployee(prisma, {
      companyId: companyA.id,
      userId: erpEng.id,
      name: erpEng.name,
      email: erpEng.email,
      role: "SITE_SUPERVISOR",
      sourceSystem: "ERP",
    });
    await syncCompanyTeamToHrm(companyA.id);

    const hrmListA = await getHrmEmployees(companyA.id);
    const rohanProfiles = hrmListA.filter((e) => e.email === erpEng.email);
    const snehaProfiles = hrmListA.filter((e) => e.email === crmExec.email);
    const consultantProfiles = hrmListA.filter((e) => e.email === consultantNoPayroll.email);

    assert.equal(rohanProfiles.length, 1, "ERP user synced exactly once into HRM");
    assert.equal(rohanProfiles[0].designation, "Site Supervisor / Engineer", "Role designation uses Site Supervisor / Engineer");
    assert.equal(rohanProfiles[0].missing_salary, true, "Missing salary must be flagged cleanly instead of invented");
    assert.equal(snehaProfiles.length, 1, "CRM user synced exactly once into HRM");
    assert.equal(snehaProfiles[0].monthly_salary, 32000, "CRM initial salary stored accurately");
    assert.equal(consultantProfiles.length, 0, "Non-payroll account excluded from HRM payroll creation");

    // Org-isolated HRM Settings
    await updateHrmSettings(companyA.id, {
      expected_checkin_time: "08:30",
      default_currency: "USD",
      currency_symbol: "$",
    });
    const settingsA = await getHrmSettings(companyA.id);
    const settingsB = await getHrmSettings(companyB.id);
    assert.equal(settingsA.expected_checkin_time, "08:30");
    assert.equal(settingsA.default_currency, "USD");
    assert.equal(settingsB.expected_checkin_time, "09:00", "Company B HRM settings remain untouched");
    assert.equal(settingsB.default_currency, "INR");

    // ─── Test 5: Salary Mark as Paid Idempotency, PDF Slip & Email Retry ───
    console.log("6. Verifying salary Mark as Paid, idempotency, PDF generation & retry...");
    const salaryRow = await createHrmSalary(companyA.id, {
      employee_id: snehaProfiles[0].id,
      payroll_month: "2026-12",
      monthly_salary: 32000,
      allowances: 3000,
      deduction: 1000,
      advance: 500,
      payment_status: "PENDING",
    });
    assert.equal(salaryRow.final_payable, 33500);

    // Pay with mocked failing SMTP -> payment succeeds, email status FAILED cleanly
    const paidWithFail = await markSalaryAsPaid(companyA.id, salaryRow.id, builderA.id, {
      payment_method: "BANK_TRANSFER",
      transaction_reference: "UTR12345",
      transportOverride: mockFailingTransport,
    });
    assert.equal(paidWithFail.payment_status, "PAID");
    assert.equal(paidWithFail.slip_email_status, "FAILED");
    assert.ok(paidWithFail.document_snapshot_id, "Finalized DocumentSnapshot linked to paid salary");

    // Second Mark as Paid click -> MUST fail with ALREADY_PAID (never duplicate payout)
    await assert.rejects(
      () =>
        markSalaryAsPaid(companyA.id, salaryRow.id, builderA.id, {
          transportOverride: mockSuccessTransport,
        }),
      /ALREADY_PAID/
    );

    // Paid salary amounts cannot be altered silently
    await assert.rejects(
      () => updateHrmSalary(companyA.id, salaryRow.id, { monthly_salary: 99999 }),
      /locked/
    );

    // Retry email safely -> PDF attached & delivered ONLY to Sneha
    const deliveriesBeforeSlip = deliveries.length;
    const retried = await retrySalarySlipEmail(companyA.id, salaryRow.id, builderA.id, mockSuccessTransport);
    assert.equal(retried.slip_email_status, "SENT");
    assert.equal(deliveries.length - deliveriesBeforeSlip, 1);
    assert.equal(deliveries[deliveries.length - 1].to, crmExec.email);
    assert.ok(
      deliveries[deliveries.length - 1].attachments?.[0]?.content?.toString("utf-8", 0, 5).startsWith("%PDF-"),
      "Salary slip email attachment must be a genuine PDF buffer"
    );

    // Deactivate Sneha -> HRM status INACTIVE, salary history preserved!
    await deleteUser(crmExec.id, companyA.id);
    const snehaAfterDeactivate = await prisma.hrmEmployee.findUnique({ where: { id: snehaProfiles[0].id } });
    assert.equal(snehaAfterDeactivate?.status, "INACTIVE");
    const preservedSalary = await prisma.hrmSalary.findUnique({ where: { id: salaryRow.id } });
    assert.equal(preservedSalary?.payment_status, "PAID");

    // ─── Test 6: Unified Document System & Immutable Snapshots ──────────────
    console.log("7. Verifying Unified Document templates, sanitization & snapshot immutability...");
    const baseCfg = await buildBaseTemplateForCompany(companyA.id, "INVOICE");
    const sanitized = sanitizeTemplateConfig(
      {
        companyName: "<script>alert(1)</script>Clean Co",
        logoUrl: "javascript:alert(1)",
      },
      baseCfg
    );
    assert.equal(sanitized.companyName, "Clean Co");
    assert.equal(sanitized.logoUrl, "");

    await saveCompanyDocumentTemplate(companyA.id, "INVOICE", { docHeading: "FIRST HEADING V1" }, builderA.id);
    const cfgV1 = await buildBaseTemplateForCompany(companyA.id, "INVOICE");
    assert.equal(cfgV1.docHeading, "FIRST HEADING V1");

    const invEntityId = `inv_${suffix}`;
    await saveDocumentSnapshot({
      companyId: companyA.id,
      docType: "INVOICE",
      entityId: invEntityId,
      docNumber: "INV-2026-001",
      payload: { docNumber: "INV-2026-001", total: 50000 },
      templateConfig: cfgV1,
      isFinalized: true,
      actorId: builderA.id,
    });

    // Update template to V2 -> finalized snapshot MUST still hold V1
    await saveCompanyDocumentTemplate(companyA.id, "INVOICE", { docHeading: "UPDATED HEADING V2" }, builderA.id);
    const frozenSnap = await getDocumentSnapshot(companyA.id, "INVOICE", invEntityId);
    assert.equal((frozenSnap?.template_config as any)?.docHeading, "FIRST HEADING V1", "Finalized snapshot immutable after template change");

    // Company B does NOT see Company A's template or snapshot
    const cfgCompanyB = await buildBaseTemplateForCompany(companyB.id, "INVOICE");
    assert.notEqual(cfgCompanyB.docHeading, "UPDATED HEADING V2");
    assert.equal(await getDocumentSnapshot(companyB.id, "INVOICE", invEntityId), null);

    // ─── Test 7: Serverless-Safe PostgreSQL Quotations Service ─────────────
    console.log("8. Verifying PostgreSQL quotations persistence & isolation...");
    const qCreated = await createCompanyQuotation({
      companyId: companyA.id,
      userId: builderA.id,
      userName: builderA.name,
      body: {
        project_id: projA1.id,
        client_name: "kpushik",
        items: [{ description: "M25 RCC", quantity: 10, unit: "cum", rate: 7650 }],
        discount_type: "FIXED",
        discount_value: 0,
        tax_rate: 18,
      },
    });
    assert.equal(qCreated.subtotal, 76500);
    assert.equal(qCreated.tax_amount, 13770);
    assert.equal(qCreated.grand_total, 90270);

    const quotesA = await listCompanyQuotations(companyA.id, { projectId: projA1.id });
    const quotesB = await listCompanyQuotations(companyB.id);
    assert.equal(quotesA.some((q) => q.id === qCreated.id), true);
    assert.equal(quotesB.some((q) => q.id === qCreated.id), false, "Company B must never see Company A quotations");

    const qUpdated = await updateCompanyQuotation(companyA.id, qCreated.id, { status: "SENT", discount_value: 500 });
    assert.equal(qUpdated?.status, "SENT");
    assert.equal(await deleteCompanyQuotation(companyA.id, qCreated.id), true);

    console.log("ALL INTEGRATION & SECURITY ASSERTIONS PASSED!");
  } finally {
    if (createdCompanyIds.length > 0 || createdUserIds.length > 0) {
      console.log("Cleaning up test fixtures...");
      // Clean up in safe FK order (only test records created by this script!)
      await prisma.emailDeliveryLog.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.activityLog.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.hrmSalary.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.hrmEmployee.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.documentSnapshot.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.documentTemplate.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.companySetting.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.expense.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.projectAssignment.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.companyMembership.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.project.deleteMany({ where: { company_id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.company.deleteMany({ where: { id: { in: createdCompanyIds } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("VERIFICATION FAILED:", err);
    process.exit(1);
  });
