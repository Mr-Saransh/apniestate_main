import { prisma } from '../src/lib/prisma';

async function seedBuilderHrmDemo() {
  console.log('🚀 Seeding realistic HRM demo data for admin@gmail.com (cl_demo_company_1)...');

  const companyId = 'cl_demo_company_1';

  // Verify company exists
  const company = await prisma.company.findUnique({
    where: { id: companyId },
  });
  if (!company) {
    console.error(`❌ Company ${companyId} not found!`);
    return;
  }
  console.log(`🏢 Found company: ${company.name}`);

  // Clean previous demo HRM records for this company if any exist
  await prisma.hrmSalary.deleteMany({ where: { company_id: companyId } });
  await prisma.hrmLeave.deleteMany({ where: { company_id: companyId } });
  await prisma.hrmAttendance.deleteMany({ where: { company_id: companyId } });
  await prisma.hrmEmployee.deleteMany({ where: { company_id: companyId } });

  // 1. Create realistic Builder corporate & site management staff
  const staff = [
    {
      name: 'Rajesh Nair',
      phone: '+91-9820123456',
      designation: 'VP - Project Execution',
      joining_date: new Date('2024-01-15T00:00:00.000Z'),
      monthly_salary: 150000,
      status: 'ACTIVE',
    },
    {
      name: 'Pooja Deshmukh',
      phone: '+91-9820234567',
      designation: 'Head of Sales & CRM',
      joining_date: new Date('2024-03-01T00:00:00.000Z'),
      monthly_salary: 110000,
      status: 'ACTIVE',
    },
    {
      name: 'Amitabh Sengupta',
      phone: '+91-9820345678',
      designation: 'Senior Site Engineer',
      joining_date: new Date('2024-05-10T00:00:00.000Z'),
      monthly_salary: 75000,
      status: 'ACTIVE',
    },
    {
      name: 'Neha Singhania',
      phone: '+91-9820456789',
      designation: 'Chief Architect & Liaison',
      joining_date: new Date('2024-02-20T00:00:00.000Z'),
      monthly_salary: 95000,
      status: 'ACTIVE',
    },
    {
      name: 'Vikramaditya Rao',
      phone: '+91-9820567890',
      designation: 'Finance & Accounts Lead',
      joining_date: new Date('2024-04-12T00:00:00.000Z'),
      monthly_salary: 85000,
      status: 'ACTIVE',
    },
    {
      name: 'Sneha Kulkarni',
      phone: '+91-9820678901',
      designation: 'CRM & Deal Closure Specialist',
      joining_date: new Date('2024-06-01T00:00:00.000Z'),
      monthly_salary: 45000,
      status: 'ACTIVE',
    },
    {
      name: 'Mohit Verma',
      phone: '+91-9820789012',
      designation: 'Pre-Sales & Telecalling Lead',
      joining_date: new Date('2024-07-15T00:00:00.000Z'),
      monthly_salary: 35000,
      status: 'ACTIVE',
    },
    {
      name: 'Kavita Joshi',
      phone: '+91-9820890123',
      designation: 'HR & Office Administrator',
      joining_date: new Date('2024-08-01T00:00:00.000Z'),
      monthly_salary: 48000,
      status: 'ACTIVE',
    },
    {
      name: 'Suresh Jadhav',
      phone: '+91-9820901234',
      designation: 'Site Safety & Quality Inspector',
      joining_date: new Date('2024-09-01T00:00:00.000Z'),
      monthly_salary: 52000,
      status: 'ACTIVE',
    },
    {
      name: 'Rohan Mehra',
      phone: '+91-9820012345',
      designation: 'Junior Billing Engineer',
      joining_date: new Date('2024-05-01T00:00:00.000Z'),
      monthly_salary: 32000,
      status: 'INACTIVE', // Inactive to show inactive filter works
    },
  ];

  const createdEmployees = [];
  for (const s of staff) {
    const emp = await prisma.hrmEmployee.create({
      data: {
        company_id: companyId,
        name: s.name,
        phone: s.phone,
        designation: s.designation,
        joining_date: s.joining_date,
        monthly_salary: s.monthly_salary,
        status: s.status,
      },
    });
    createdEmployees.push(emp);
  }
  console.log(`✅ Created ${createdEmployees.length} employees`);

  // Active staff only for new records
  const activeStaff = createdEmployees.filter((e) => e.status === 'ACTIVE');

  // 2. Attendance Records for Current Month
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const currentDay = now.getDate();

  console.log(`📅 Seeding attendance for current month (${year}-${String(month + 1).padStart(2, '0')})...`);

  // Days to log: past 5 days up to today
  const daysToLog = [];
  for (let d = Math.max(1, currentDay - 5); d <= currentDay; d++) {
    const dateObj = new Date(Date.UTC(year, month, d, 0, 0, 0, 0));
    daysToLog.push({ dayNum: d, date: dateObj });
  }

  for (const day of daysToLog) {
    for (let i = 0; i < activeStaff.length; i++) {
      const emp = activeStaff[i];
      let status = 'PRESENT';
      let notes: string | null = null;

      // Realistic variation
      if (day.dayNum === currentDay) {
        // Today
        if (i === 1) {
          status = 'PRESENT';
          notes = 'In-office & client showroom tour';
        } else if (i === 2) {
          status = 'HALF_DAY';
          notes = 'Municipal corporation site review (1st half)';
        } else if (i === 5) {
          status = 'ABSENT';
          notes = 'Family emergency';
        } else {
          status = 'PRESENT';
        }
      } else if (day.dayNum === currentDay - 1) {
        if (i === 4) {
          status = 'HALF_DAY';
          notes = 'Bank audit meeting';
        } else if (i === 6) {
          status = 'ABSENT';
          notes = 'Sick leave applied';
        } else {
          status = 'PRESENT';
        }
      } else {
        // Earlier days: mostly present, occasional half-day or absent
        if ((i + day.dayNum) % 7 === 0) {
          status = 'HALF_DAY';
          notes = 'Field visit';
        } else if ((i + day.dayNum) % 11 === 0) {
          status = 'ABSENT';
        } else {
          status = 'PRESENT';
        }
      }

      await prisma.hrmAttendance.create({
        data: {
          company_id: companyId,
          employee_id: emp.id,
          date: day.date,
          status,
          notes,
        },
      });
    }
  }
  console.log(`✅ Seeded attendance for ${daysToLog.length} days across ${activeStaff.length} employees`);

  // 3. Leave Requests
  console.log('📝 Seeding leave records...');
  // Pending requests for builder to interact with:
  await prisma.hrmLeave.create({
    data: {
      company_id: companyId,
      employee_id: activeStaff[5].id, // Sneha Kulkarni
      leave_date: new Date(Date.UTC(year, month, Math.min(28, currentDay + 2))),
      leave_type: 'Casual Leave',
      reason: 'Attending family function in Pune',
      status: 'PENDING',
    },
  });

  await prisma.hrmLeave.create({
    data: {
      company_id: companyId,
      employee_id: activeStaff[8].id, // Suresh Jadhav
      leave_date: new Date(Date.UTC(year, month, Math.min(28, currentDay + 3))),
      leave_type: 'Sick Leave',
      reason: 'Dental surgery & recovery',
      status: 'PENDING',
    },
  });

  // Approved leave
  await prisma.hrmLeave.create({
    data: {
      company_id: companyId,
      employee_id: activeStaff[2].id, // Amitabh Sengupta
      leave_date: new Date(Date.UTC(year, month, Math.max(1, currentDay - 4))),
      leave_type: 'Casual Leave',
      reason: 'Personal legal documentation work',
      status: 'APPROVED',
      action_by: 'Aditya Sharma (Builder)',
      action_at: new Date(Date.UTC(year, month, Math.max(1, currentDay - 5))),
    },
  });

  await prisma.hrmLeave.create({
    data: {
      company_id: companyId,
      employee_id: activeStaff[0].id, // Rajesh Nair
      leave_date: new Date(Date.UTC(year, month, Math.max(1, currentDay - 3))),
      leave_type: 'Other',
      reason: 'CREDAI Real Estate Summit participation',
      status: 'APPROVED',
      action_by: 'Aditya Sharma (Builder)',
      action_at: new Date(Date.UTC(year, month, Math.max(1, currentDay - 4))),
    },
  });

  // Rejected leave
  await prisma.hrmLeave.create({
    data: {
      company_id: companyId,
      employee_id: activeStaff[6].id, // Mohit Verma
      leave_date: new Date(Date.UTC(year, month, Math.max(1, currentDay - 2))),
      leave_type: 'Casual Leave',
      reason: 'Weekend trip extension during project launch',
      status: 'REJECTED',
      action_by: 'Aditya Sharma (Builder)',
      action_at: new Date(Date.UTC(year, month, Math.max(1, currentDay - 3))),
    },
  });
  console.log('✅ Seeded 5 leave records (2 Pending, 2 Approved, 1 Rejected)');

  // 4. Monthly Salaries (Previous Month: September 2026, Current Month: October 2026)
  const currentMonthCode = `${year}-${String(month + 1).padStart(2, '0')}`;
  const prevMonthDate = new Date(year, month - 1, 1);
  const prevMonthCode = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

  console.log(`💰 Seeding salaries for ${prevMonthCode} and ${currentMonthCode}...`);

  // Previous month salaries (All PAID)
  for (const emp of activeStaff) {
    const monthlySalary = emp.monthly_salary;
    const deduction = 0;
    const advanceRecovery = emp.name === 'Mohit Verma' ? 3000 : 0;
    const finalPayable = monthlySalary - deduction - advanceRecovery;

    await prisma.hrmSalary.create({
      data: {
        company_id: companyId,
        employee_id: emp.id,
        payroll_month: prevMonthCode,
        monthly_salary: monthlySalary,
        deduction,
        advance: advanceRecovery,
        final_payable: finalPayable,
        payment_status: 'PAID',
        paid_at: new Date(year, month, 5),
        notes: `Processed on 5th via HDFC Corporate Salary Account`,
      },
    });
  }

  // Current month salaries (Mix of PAID and PENDING for builder to review)
  for (let i = 0; i < activeStaff.length; i++) {
    const emp = activeStaff[i];
    const monthlySalary = emp.monthly_salary;
    const deduction = i === 2 ? 2500 : i === 6 ? 1500 : 0;
    const advanceRecovery = i === 5 ? 5000 : 0;
    const finalPayable = monthlySalary - deduction - advanceRecovery;
    const isPaid = i < 4; // First 4 paid, rest pending

    await prisma.hrmSalary.create({
      data: {
        company_id: companyId,
        employee_id: emp.id,
        payroll_month: currentMonthCode,
        monthly_salary: monthlySalary,
        deduction,
        advance: advanceRecovery,
        final_payable: finalPayable,
        payment_status: isPaid ? 'PAID' : 'PENDING',
        paid_at: isPaid ? new Date(year, month, currentDay) : null,
        notes: isPaid
          ? 'Direct Bank Transfer'
          : i === 5
          ? 'Deducted ₹5,000 festival advance recovery'
          : 'Pending executive director approval',
      },
    });
  }
  console.log('✅ Seeded current & previous month salaries');

  console.log('🎉 HRM demo data successfully created for admin@gmail.com!');
}

seedBuilderHrmDemo()
  .catch((err) => {
    console.error('❌ Error seeding HRM demo data:', err);
  })
  .finally(() => prisma.$disconnect());
