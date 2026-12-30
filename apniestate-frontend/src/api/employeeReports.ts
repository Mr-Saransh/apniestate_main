import { apiClient } from './client';

export type EmployeeReportCategory =
  | 'ISSUE'
  | 'MISTAKE_CORRECTION'
  | 'SAFETY'
  | 'MATERIAL'
  | 'FINANCE_QUERY'
  | 'HR_GRIEVANCE'
  | 'CRM_ESCALATION'
  | 'FEEDBACK'
  | 'OTHER';

export type EmployeeReportPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type EmployeeReportStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';

export interface EmployeeReportItem {
  id: string;
  company_id: string;
  project_id?: string | null;
  reporter_id?: string | null;
  reporter_role: string;
  category: EmployeeReportCategory;
  priority: EmployeeReportPriority;
  title: string;
  description: string;
  attachment_url?: string | null;
  is_anonymous: boolean;
  status: EmployeeReportStatus;
  builder_reply?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
  project?: { id: string; name: string } | null;
  reporter?: { id?: string | null; name: string; email?: string | null; role: string } | null;
  reviewer?: { id: string; name: string; role: string } | null;
}

export interface EmployeeReportsListResponse {
  reports: EmployeeReportItem[];
  open_count: number;
  is_builder_view: boolean;
}

export const employeeReportsApi = {
  list: (filters?: { status?: string; category?: string; priority?: string; project_id?: string }) => {
    const params = new URLSearchParams();
    if (filters?.status && filters.status !== 'ALL') params.set('status', filters.status);
    if (filters?.category && filters.category !== 'ALL') params.set('category', filters.category);
    if (filters?.priority && filters.priority !== 'ALL') params.set('priority', filters.priority);
    if (filters?.project_id && filters.project_id !== 'ALL') params.set('project_id', filters.project_id);
    const qs = params.toString();
    return apiClient.get<EmployeeReportsListResponse>(`/employee-reports${qs ? `?${qs}` : ''}`, { noCache: true });
  },

  create: (payload: {
    title: string;
    description: string;
    category: EmployeeReportCategory;
    priority: EmployeeReportPriority;
    project_id?: string | null;
    attachment_url?: string | null;
    is_anonymous?: boolean;
  }) => apiClient.post<EmployeeReportItem>('/employee-reports', payload),

  update: (
    id: string,
    payload: Partial<{
      status: EmployeeReportStatus;
      builder_reply: string | null;
      title: string;
      description: string;
      category: EmployeeReportCategory;
      priority: EmployeeReportPriority;
      project_id: string | null;
      attachment_url: string | null;
    }>
  ) => apiClient.patch<EmployeeReportItem>(`/employee-reports/${id}`, payload),

  remove: (id: string) => apiClient.delete<null>(`/employee-reports/${id}`),
};
