import { apiClient } from './client';

export interface Expense {
  id: string;
  amount: number;
  category: string;
  description?: string;
  site_id?: string | null;
  project_id?: string | null;
  vendor_id?: string | null;
  invoice_id?: string | null;
  user_id: string;
  date: string;
  receipt_url?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAID';
  reference_id?: string | null;
  source_type?: string;
  created_at: string;
  updated_at: string;
  project?: { id: string; name: string } | null;
  site?: { id: string; name: string } | null;
  user?: { id: string; name: string; role?: string } | null;
}

export interface OrgExpenseSummaryResponse {
  summary: {
    total_amount: number;
    approved_amount: number;
    pending_amount: number;
    expense_count: number;
    project_count: number;
  };
  project_breakdown: {
    project_id: string;
    project_name: string;
    total: number;
    approved: number;
    pending: number;
    count: number;
  }[];
  category_breakdown: {
    category: string;
    total: number;
    count: number;
    percentage: number;
  }[];
  daily_summary: {
    date: string;
    total: number;
    count: number;
  }[];
  projects: { id: string; name: string; status: string; budget: number }[];
  records: Expense[];
}

export const expensesApi = {
  getExpenses: (projectId?: string, date?: string) => {
    const params = new URLSearchParams();
    if (projectId) params.set('project_id', projectId);
    if (date) params.set('date', date);
    const qs = params.toString();
    return apiClient.get<Expense[]>(`/expenses${qs ? `?${qs}` : ''}`);
  },

  createExpense: (data: Partial<Expense>) =>
    apiClient.post<Expense>('/expenses', data),

  updateExpense: (id: string, data: Partial<Expense>) =>
    apiClient.patch<Expense>(`/expenses/${id}`, data),

  deleteExpense: (id: string) =>
    apiClient.delete<null>(`/expenses/${id}`),

  getOrgExpenses: (params?: {
    period?: 'daily' | 'weekly' | 'monthly' | 'custom';
    from?: string;
    to?: string;
    projectId?: string;
    category?: string;
    status?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.period) q.set('period', params.period);
    if (params?.from) q.set('from', params.from);
    if (params?.to) q.set('to', params.to);
    if (params?.projectId) q.set('project_id', params.projectId);
    if (params?.category) q.set('category', params.category);
    if (params?.status) q.set('status', params.status);
    const qs = q.toString();
    return apiClient.get<OrgExpenseSummaryResponse>(`/finance/org-expenses${qs ? `?${qs}` : ''}`);
  },
};
