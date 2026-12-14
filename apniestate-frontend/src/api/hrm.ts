import { apiClient } from './client';

export interface HrmEmployee {
  id: string;
  company_id: string;
  user_id?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  designation?: string | null;
  department?: string | null;
  joining_date: string;
  employment_type?: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'CONSULTANT' | 'OWNER' | 'NON_PAYROLL';
  salary_frequency?: 'MONTHLY' | 'WEEKLY' | 'DAILY' | 'CONTRACT';
  monthly_salary: number;
  assigned_project_id?: string | null;
  assigned_project?: { id: string; name: string } | null;
  payroll_eligible?: boolean;
  source_system?: string;
  missing_salary?: boolean;
  notes?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
  attendances?: HrmAttendance[];
  leaves?: HrmLeave[];
  salaries?: HrmSalary[];
}

export interface HrmAttendance {
  id: string;
  company_id: string;
  employee_id: string;
  date: string;
  status: 'PRESENT' | 'ABSENT' | 'HALF_DAY';
  notes?: string | null;
  created_at: string;
  updated_at: string;
  employee?: {
    id: string;
    name: string;
    designation?: string | null;
    phone?: string | null;
    status: 'ACTIVE' | 'INACTIVE';
  };
}

export interface HrmAttendanceTotals {
  presentDays: number;
  absentDays: number;
  halfDays: number;
  totalRecords: number;
}

export interface HrmAttendanceResponse {
  attendances: HrmAttendance[];
  totals: HrmAttendanceTotals;
}

export interface HrmLeave {
  id: string;
  company_id: string;
  employee_id: string;
  leave_date: string;
  leave_type: 'Casual Leave' | 'Sick Leave' | 'Other';
  reason?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  action_by?: string | null;
  action_at?: string | null;
  created_at: string;
  updated_at: string;
  employee?: {
    id: string;
    name: string;
    designation?: string | null;
    phone?: string | null;
    status: 'ACTIVE' | 'INACTIVE';
  };
}

export interface HrmSalary {
  id: string;
  company_id: string;
  employee_id: string;
  payroll_month: string; // YYYY-MM
  monthly_salary: number;
  allowances?: number;
  deduction: number;
  advance: number; // Advance Recovery
  final_payable: number;
  salary_period_start?: string | null;
  salary_period_end?: string | null;
  payment_status: 'PAID' | 'PENDING';
  paid_at?: string | null;
  payment_method?: string | null;
  transaction_reference?: string | null;
  paid_by?: string | null;
  slip_number?: string | null;
  slip_email_status?: 'PENDING' | 'SENT' | 'FAILED' | 'EXCLUDED';
  slip_email_sent_at?: string | null;
  slip_email_error?: string | null;
  document_snapshot_id?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
  employee?: {
    id: string;
    name: string;
    email?: string | null;
    designation?: string | null;
    department?: string | null;
    phone?: string | null;
    status: 'ACTIVE' | 'INACTIVE';
    monthly_salary: number;
    payroll_eligible?: boolean;
  };
}

export interface HrmStats {
  activeEmployees: number;
  presentToday: number;
  pendingLeaves: number;
  pendingSalariesCount: number;
  pendingSalariesAmount: number;
  currentPayrollMonth: string;
}

export interface HrmOrganizationSettings {
  expected_checkin_time: string;
  expected_checkout_time: string;
  grace_period_minutes: number;
  working_days: string[];
  weekly_holidays: string[];
  salary_cycle: 'MONTHLY' | 'BIWEEKLY' | 'WEEKLY';
  salary_payday: number;
  default_currency: string;
  currency_symbol: string;
  attendance_requires_manual_checkin: boolean;
}

export const hrmApi = {
  // Stats
  getStats: () => apiClient.get<HrmStats>('/crm/hrm/stats', { noCache: true }),

  // Settings
  getSettings: () => apiClient.get<HrmOrganizationSettings>('/crm/hrm/settings', { noCache: true }),
  updateSettings: (data: Partial<HrmOrganizationSettings>) =>
    apiClient.put<HrmOrganizationSettings>('/crm/hrm/settings', data),

  // Employees
  getEmployees: (params?: { search?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.status) sp.set('status', params.status);
    const qs = sp.toString();
    return apiClient.get<HrmEmployee[]>(`/crm/hrm/employees${qs ? `?${qs}` : ''}`, { noCache: true });
  },

  syncTeam: () =>
    apiClient.post<{ created: number; linked: number; skipped: number }>('/crm/hrm/employees/sync', {}),

  getEmployee: (id: string) => apiClient.get<HrmEmployee>(`/crm/hrm/employees/${id}`, { noCache: true }),

  createEmployee: (data: {
    name: string;
    email?: string | null;
    phone?: string;
    designation?: string;
    department?: string;
    joining_date: string;
    employment_type?: string;
    salary_frequency?: string;
    monthly_salary: number;
    assigned_project_id?: string | null;
    payroll_eligible?: boolean;
    notes?: string;
    status?: 'ACTIVE' | 'INACTIVE';
  }) => apiClient.post<HrmEmployee>('/crm/hrm/employees', data),

  updateEmployee: (id: string, data: Partial<HrmEmployee>) =>
    apiClient.patch<HrmEmployee>(`/crm/hrm/employees/${id}`, data),

  deleteEmployee: (id: string) => apiClient.delete<void>(`/crm/hrm/employees/${id}`),

  // Attendance
  getAttendances: (params?: { date?: string; month?: string; employee_id?: string }) => {
    const sp = new URLSearchParams();
    if (params?.date) sp.set('date', params.date);
    if (params?.month) sp.set('month', params.month);
    if (params?.employee_id) sp.set('employee_id', params.employee_id);
    const qs = sp.toString();
    return apiClient.get<HrmAttendanceResponse>(`/crm/hrm/attendance${qs ? `?${qs}` : ''}`, { noCache: true });
  },

  markAttendance: (data: {
    employee_id: string;
    date: string;
    status: 'PRESENT' | 'ABSENT' | 'HALF_DAY';
    notes?: string;
  }) => apiClient.post<HrmAttendance>('/crm/hrm/attendance', data),

  updateAttendance: (id: string, data: { status?: 'PRESENT' | 'ABSENT' | 'HALF_DAY'; notes?: string }) =>
    apiClient.patch<HrmAttendance>(`/crm/hrm/attendance/${id}`, data),

  // Leave
  getLeaves: (params?: { employee_id?: string; month?: string; leave_type?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.employee_id) sp.set('employee_id', params.employee_id);
    if (params?.month) sp.set('month', params.month);
    if (params?.leave_type) sp.set('leave_type', params.leave_type);
    if (params?.status) sp.set('status', params.status);
    const qs = sp.toString();
    return apiClient.get<HrmLeave[]>(`/crm/hrm/leave${qs ? `?${qs}` : ''}`, { noCache: true });
  },

  createLeave: (data: {
    employee_id: string;
    leave_date: string;
    leave_type: 'Casual Leave' | 'Sick Leave' | 'Other';
    reason?: string;
  }) => apiClient.post<HrmLeave>('/crm/hrm/leave', data),

  updateLeaveStatus: (id: string, status: 'APPROVED' | 'REJECTED' | 'PENDING') =>
    apiClient.patch<HrmLeave>(`/crm/hrm/leave/${id}`, { status }),

  // Salary
  getSalaries: (params?: { month?: string; employee_id?: string; payment_status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.month) sp.set('month', params.month);
    if (params?.employee_id) sp.set('employee_id', params.employee_id);
    if (params?.payment_status) sp.set('payment_status', params.payment_status);
    const qs = sp.toString();
    return apiClient.get<HrmSalary[]>(`/crm/hrm/salary${qs ? `?${qs}` : ''}`, { noCache: true });
  },

  createSalary: (data: {
    employee_id: string;
    payroll_month: string;
    monthly_salary?: number;
    allowances?: number;
    deduction?: number;
    advance?: number;
    payment_status?: 'PAID' | 'PENDING';
    notes?: string;
  }) => apiClient.post<HrmSalary>('/crm/hrm/salary', data),

  updateSalary: (
    id: string,
    data: {
      monthly_salary?: number;
      allowances?: number;
      deduction?: number;
      advance?: number;
      payment_status?: 'PAID' | 'PENDING';
      notes?: string;
    }
  ) => apiClient.patch<HrmSalary>(`/crm/hrm/salary/${id}`, data),

  markSalaryPaid: (
    id: string,
    data: {
      paid_at?: string;
      payment_method?: 'BANK_TRANSFER' | 'UPI' | 'CASH' | 'CHEQUE' | 'OTHER';
      transaction_reference?: string;
      notes?: string;
      template_config?: Record<string, any>;
      payload_overrides?: Record<string, any>;
    }
  ) => apiClient.post<HrmSalary>(`/crm/hrm/salary/${id}/mark-paid`, data),

  retrySalaryEmail: (id: string) =>
    apiClient.post<HrmSalary>(`/crm/hrm/salary/${id}/retry-email`, {}),
};
