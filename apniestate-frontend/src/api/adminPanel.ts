import { API_BASE } from './client';

interface AdminApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: { code: string; message: string };
}

class AdminApiClient {
  private getToken(): string | null {
    return localStorage.getItem('admin_panel_token');
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<AdminApiResponse<T>> {
    const token = this.getToken();
    const isLogin = endpoint.startsWith('/admin-panel/login');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...((options.headers as Record<string, string>) || {}),
    };

    if (token && !isLogin) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
      });
    } catch {
      throw new Error('Unable to reach server. Please check your connection or API URL.');
    }

    if (response.ok && response.headers.get('content-type')?.includes('text/csv')) {
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = response.headers.get('content-disposition')?.split('filename=')[1]?.replace(/"/g, '') || 'export.csv';
      a.click();
      URL.revokeObjectURL(url);
      return { success: true } as AdminApiResponse<T>;
    }

    const rawText = await response.text();
    let json: AdminApiResponse<T> = { success: response.ok };
    if (rawText) {
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error(`Server returned invalid response (HTTP ${response.status})`);
      }
    }
    if (!response.ok) {
      throw new Error(
        json.error?.message ||
          json.message ||
          (response.status === 401 ? 'Unauthorized' : `Request failed (HTTP ${response.status})`)
      );
    }
    return json;
  }

  async get<T>(endpoint: string): Promise<AdminApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'GET' });
  }

  async post<T>(endpoint: string, body?: unknown): Promise<AdminApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }
}

export const adminClient = new AdminApiClient();

export interface AdminUser {
  id: string;
  name: string;
  email: string | null;
  username?: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  role?: string;
  company_roles?: string[];
  is_builder?: boolean;
  is_active?: boolean;
  platform_controlled?: boolean;
  subscription_status: string;
  is_demo?: boolean;
  is_paid_active?: boolean;
  profile_completed: boolean;
  onboarded?: boolean;
  company_id?: string | null;
  company_name?: string | null;
  owner_builder_id?: string | null;
  owner_builder_name?: string | null;
  owner_builder_email?: string | null;
  project_count?: number;
  created_at: string;
  latest_subscription: {
    id?: string;
    type: string | null;
    status: string;
    amount: number | null;
    is_demo?: boolean;
    starts_at: string;
    expires_at: string;
    days_remaining?: number;
    payment_id: string | null;
  } | null;
}

export interface AdminBuilder extends AdminUser {
  account_count: number;
  accounts: AdminUser[];
}

export interface AdminOverviewStats {
  total_users: number;
  total_builders: number;
  total_team_accounts: number;
  paid_active: number;
  trial_active: number;
  pending_trials: number;
  expired: number;
  deactivated: number;
}

export interface AdminOverviewResponse {
  builders: AdminBuilder[];
  users: AdminUser[];
  stats: AdminOverviewStats;
}

export interface AdminAuditEntry {
  id: string;
  created_at: string;
  action: string;
  actor: string;
  reason: string;
  previous_expiry?: string | null;
  new_expiry?: string | null;
  previous_status?: string | null;
  new_status?: string | null;
}

export interface ManageUserTrialPayload {
  action: 'EXTEND' | 'GRANT' | 'SET_EXPIRY' | 'TERMINATE';
  reason: string;
  request_id: string;
  days?: number;
  date?: string;
}

export const adminPanelApi = {
  login: (username: string, password: string) =>
    adminClient.post<{ token: string; username: string }>('/admin-panel/login', { username, password }),

  getOverview: () =>
    adminClient.get<AdminOverviewResponse>('/admin-panel/overview'),

  getUsers: () =>
    adminClient.get<AdminUser[]>('/admin-panel/users'),

  approveTrial: (userId: string, reason: string) =>
    adminClient.post<any>('/admin-panel/approve-trial', { user_id: userId, reason }),

  rejectTrial: (userId: string, reason: string) =>
    adminClient.post<any>('/admin-panel/reject-trial', { user_id: userId, reason }),

  manageUserTrial: (userId: string, payload: ManageUserTrialPayload) =>
    adminClient.post<{
      company_id: string;
      subscription_id: string;
      status: string;
      expiry: string;
      remaining: number;
    }>(`/admin-panel/users/${encodeURIComponent(userId)}/trial`, payload),

  toggleUserStatus: (userId: string, payload: { active: boolean; reason: string; request_id: string }) =>
    adminClient.post<any>(`/admin-panel/users/${encodeURIComponent(userId)}/status`, payload),

  terminateUser: (userId: string, payload: { reason: string; request_id: string; confirm: 'DELETE'; delete_team?: boolean }) =>
    adminClient.post<{ deleted_users: number; company_deleted: boolean }>(
      `/admin-panel/users/${encodeURIComponent(userId)}/terminate`,
      payload
    ),

  getUserHistory: (userId: string, companyId?: string | null) =>
    adminClient.get<{ items: AdminAuditEntry[] }>(
      `/admin-panel/users/${encodeURIComponent(userId)}/history${companyId ? `?company_id=${encodeURIComponent(companyId)}` : ''}`
    ),

  exportCsv: () =>
    adminClient.get<any>('/admin-panel/export-csv'),
};
