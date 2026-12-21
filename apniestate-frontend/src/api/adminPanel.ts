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
  phone: string | null;
  city: string | null;
  state: string | null;
  subscription_status: string;
  profile_completed: boolean;
  company_id?: string | null;
  company_name?: string | null;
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

  exportCsv: () =>
    adminClient.get<any>('/admin-panel/export-csv'),
};
