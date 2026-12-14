import { apiClient, type ApiResponse } from './client';

// ─── Types ───────────────────────────────────────────────────

export interface CrmLeadFolder {
  id: string;
  company_id: string;
  name: string;
  color?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  total_leads?: number;
  unassigned_leads?: number;
  creator?: { id: string; name: string } | null;
  access_users?: { id: string; name: string; email?: string | null }[];
}

export interface CrmLead {
  id: string;
  company_id: string;
  project_id?: string | null;
  folder_id?: string | null;
  name: string;
  initials?: string;
  avatar_color?: string;
  phone?: string | null;
  email?: string | null;
  type: 'BUYER' | 'SELLER' | 'INVESTOR' | 'RENTER';
  status: 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'SITE_VISIT' | 'NEGOTIATION' | 'BOOKED' | 'LOST';
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  source?: string | null;
  budget?: string | null;
  city?: string | null;
  tags: string[];
  assigned_to?: string | null;
  created_by: string;
  notes?: string | null;
  last_contacted_at?: string | null;
  upload_date?: string;
  created_at: string;
  updated_at: string;
  assignee?: { id: string; name: string; email?: string } | null;
  creator?: { id: string; name: string; email?: string } | null;
  project?: { id: string; name: string } | null;
  folder?: { id: string; name: string; color?: string | null } | null;
  _count?: { followups: number; deals: number };
  followups?: CrmFollowup[];
  activities?: CrmActivity[];
  deals?: CrmDeal[];
}

export interface CrmFollowup {
  id: string;
  company_id: string;
  lead_id: string;
  created_by: string;
  note?: string | null;
  status: 'PENDING' | 'COMPLETED' | 'CANCELLED';
  due_at: string;
  completed_at?: string | null;
  outcome?: string | null;
  created_at: string;
  lead?: Pick<CrmLead, 'id' | 'name' | 'initials' | 'avatar_color' | 'phone' | 'status' | 'assigned_to'>;
}

export interface CrmActivity {
  id: string;
  company_id: string;
  lead_id?: string | null;
  project_id?: string | null;
  created_by: string;
  type: 'TASK' | 'SITE_VISIT' | 'MEETING' | 'CALL' | 'NOTE';
  title: string;
  description?: string | null;
  due_at?: string | null;
  completed: boolean;
  completed_at?: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  created_at: string;
  lead?: Pick<CrmLead, 'id' | 'name' | 'initials' | 'avatar_color' | 'assigned_to'> | null;
}

export interface ChannelPartner {
  id: string;
  name: string;
  email: string;
  phone: string;
  referral_code: string;
  commission_rate?: number;
  status: string;
  notes?: string | null;
  created_at: string;
  deals_count: number;
  total_deal_amount: number;
  total_commission: number;
  total_received: number;
  recent_deals?: any[];
}

export interface CrmDeal {
  id: string;
  company_id: string;
  lead_id: string;
  project_id?: string | null;
  created_by: string;
  customer_name: string;
  property_name?: string | null;
  deal_value: number;
  commission: number;
  amount_received: number;
  due_amount?: number;
  channel_partner_id?: string | null;
  referral_code?: string | null;
  payment_mode?: string;
  transaction_id?: string | null;
  deal_date: string;
  notes?: string | null;
  created_at: string;
  lead?: Pick<CrmLead, 'id' | 'name' | 'initials' | 'avatar_color' | 'assigned_to'>;
  project?: { id: string; name: string } | null;
  channel_partner?: { id: string; name: string; referral_code: string; phone?: string | null } | null;
}

export interface CrmProperty {
  id: string;
  company_id: string;
  project_id?: string | null;
  name: string;
  address?: string | null;
  price?: string | null;
  type?: string;
  beds?: number;
  baths?: number;
  sqft?: string | null;
  status?: string;
  image_url?: string | null;
  featured: boolean;
  created_at: string;
  project?: { id: string; name: string } | null;
}

export interface CrmTeamMember {
  id: string;
  membership_id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  crm_role: 'BUILDER' | 'CRM_MANAGER' | 'TELECALLER' | 'HR';
  roles: string[];
  status: 'ACTIVE' | 'INACTIVE' | 'RESIGNED';
  assigned_leads_count: number;
  last_active_at?: string | null;
  created_at: string;
}

export interface CrmPendingInvitation {
  id: string;
  email: string;
  role: string;
  status: string;
  expires_at: string;
  created_at: string;
  invited_by: string;
}

export interface CrmTeamResponse {
  members: CrmTeamMember[];
  pendingInvitations: CrmPendingInvitation[];
  userCrmRole: 'BUILDER' | 'CRM_MANAGER' | 'TELECALLER';
}

export interface CrmAnalytics {
  crmRole?: 'BUILDER' | 'CRM_MANAGER' | 'TELECALLER';
  // Telecaller metrics
  myLeads?: number;
  myBookings?: number;
  mySiteVisits?: number;
  recentLeads?: any[];
  todayFollowupList?: any[];
  // Shared / Manager / Builder metrics
  totalLeads?: number;
  activeLeads?: number;
  totalCustomers?: number;
  totalDeals?: number;
  conversionRate: number;
  totalRevenue?: number;
  totalCommission?: number;
  totalReceived?: number;
  pendingFollowups?: number;
  overdueFollowups?: number;
  todayFollowups?: number;
  pendingActivities?: number;
  unassignedLeads?: number;
  crmTeamCount?: number;
  pipeline: { stage: string; count: number }[];
  sources?: { name: string; value: number; color: string }[];
  teamPerformance?: {
    userId: string;
    name: string;
    email?: string;
    phone?: string;
    role: string;
    assignedLeads: number;
    bookedLeads: number;
    conversionRate: number;
  }[];
  recentActivityLogs?: any[];
}

export interface CrmMemberSession {
  id: string;
  login_at: string;
  logout_at: string | null;
  duration_minutes: number;
  is_current: boolean;
}

export interface CrmMemberActivityItem {
  id: string;
  type: string;
  title: string;
  description?: string | null;
  created_at: string;
  lead?: {
    id: string;
    name: string;
    phone?: string | null;
    status: string;
    initials: string;
    avatar_color: string;
  } | null;
}

export interface CrmMemberActivityResponse {
  member: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    role: string;
    crm_roles: string[];
    status: string;
    last_active_at: string | null;
    created_at: string;
  };
  timeTracking: {
    totalActiveMinutes: number;
    totalActiveHours: string;
    lastLoginAt: string | null;
    lastLogoutAt: string | null;
    isCurrentlyOnline: boolean;
    sessions: CrmMemberSession[];
  };
  actionSummary: {
    totalActions: number;
    callAttempts: number;
    whatsappMessages: number;
    statusChanges: number;
    notesAdded: number;
    siteVisits: number;
    assignedLeads: number;
    pipelineBreakdown: Record<string, number>;
    followupsCount: number;
    completedFollowups: number;
  };
  activities: CrmMemberActivityItem[];
}

// ─── API Client ──────────────────────────────────────────────

export const crmApi = {
  // Lead Folders
  getFolders: () => apiClient.get<CrmLeadFolder[]>('/crm/folders'),
  createFolder: (data: { name: string; color?: string }) =>
    apiClient.post<CrmLeadFolder>('/crm/folders', data),
  updateFolder: (id: string, data: { name?: string; color?: string }) =>
    apiClient.put<CrmLeadFolder>(`/crm/folders/${id}`, data),
  deleteFolder: (id: string) => apiClient.delete(`/crm/folders/${id}`),
  updateFolderAccess: (id: string, data: { user_ids: string[]; distribute_leads?: boolean }) =>
    apiClient.put<{ folder_id: string; access_users: { id: string; name: string; email?: string | null }[]; distributed_leads_count: number }>(
      `/crm/folders/${id}/access`,
      data
    ),
  distributeFolders: (data: {
    assignments: { folder_id: string; user_ids: string[] }[];
    assign_unassigned_leads?: boolean;
  }) =>
    apiClient.post<{ folders_updated: number; permissions_count: number; leads_assigned: number }>(
      '/crm/folders/distribute',
      data
    ),

  // Leads
  getLeads: (params?: {
    search?: string;
    status?: string;
    project_id?: string;
    assigned_to?: string;
    folder_id?: string;
    upload_date?: string;
    tz_offset?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.status) sp.set('status', params.status);
    if (params?.project_id) sp.set('project_id', params.project_id);
    if (params?.assigned_to) sp.set('assigned_to', params.assigned_to);
    if (params?.folder_id) sp.set('folder_id', params.folder_id);
    if (params?.upload_date) sp.set('upload_date', params.upload_date);
    if (params?.tz_offset !== undefined) sp.set('tz_offset', String(params.tz_offset));
    const qs = sp.toString();
    return apiClient.get<CrmLead[]>(`/crm/leads${qs ? `?${qs}` : ''}`);
  },
  getLead: (id: string) => apiClient.get<CrmLead>(`/crm/leads/${id}`),
  createLead: (data: Partial<CrmLead>) => apiClient.post<CrmLead>('/crm/leads', data),
  updateLead: (
    id: string,
    data: Partial<CrmLead> & { activity_title?: string; activity_type?: string }
  ) => apiClient.put<CrmLead>(`/crm/leads/${id}`, data),
  deleteLead: (id: string) => apiClient.delete(`/crm/leads/${id}`),
  importLeads: (
    leads: any[],
    options?: { folder_id?: string | null; assigned_to?: string | null; upload_date?: string }
  ) => apiClient.post('/crm/leads/import', { leads, ...options }),

  // Followups
  getFollowups: (filter?: string) => {
    const qs = filter ? `?filter=${filter}` : '';
    return apiClient.get<CrmFollowup[]>(`/crm/followups${qs}`);
  },
  createFollowup: (data: { lead_id: string; due_at: string; note?: string }) =>
    apiClient.post<CrmFollowup>('/crm/followups', data),
  updateFollowup: (id: string, data: Partial<CrmFollowup>) =>
    apiClient.put<CrmFollowup>(`/crm/followups/${id}`, data),
  deleteFollowup: (id: string) => apiClient.delete(`/crm/followups/${id}`),

  // Activities
  getActivities: (params?: { type?: string; completed?: string }) => {
    const sp = new URLSearchParams();
    if (params?.type) sp.set('type', params.type);
    if (params?.completed) sp.set('completed', params.completed);
    const qs = sp.toString();
    return apiClient.get<CrmActivity[]>(`/crm/activities${qs ? `?${qs}` : ''}`);
  },
  createActivity: (data: Partial<CrmActivity>) =>
    apiClient.post<CrmActivity>('/crm/activities', data),
  updateActivity: (id: string, data: Partial<CrmActivity>) =>
    apiClient.put<CrmActivity>(`/crm/activities/${id}`, data),
  deleteActivity: (id: string) => apiClient.delete(`/crm/activities/${id}`),

  // Deals
  getDeals: () => apiClient.get<CrmDeal[]>('/crm/deals'),
  createDeal: (data: Partial<CrmDeal>) => apiClient.post<CrmDeal>('/crm/deals', data),
  deleteDeal: (id: string) => apiClient.delete(`/crm/deals/${id}`),
  payDealDue: (dealId: string, data: { amount: number; payment_mode?: string; notes?: string }) =>
    apiClient.post<CrmDeal>(`/crm/deals/${dealId}/pay`, data),

  // Channel Partners
  getChannelPartners: () => apiClient.get<ChannelPartner[]>('/crm/channel-partners'),
  createChannelPartner: (data: { name: string; email: string; phone: string; commission_rate?: number; notes?: string }) =>
    apiClient.post<ChannelPartner>('/crm/channel-partners', data),
  deleteChannelPartner: (id: string) => apiClient.delete(`/crm/channel-partners/${id}`),

  // Properties
  getProperties: () => apiClient.get<CrmProperty[]>('/crm/properties'),
  createProperty: (data: Partial<CrmProperty>) => apiClient.post<CrmProperty>('/crm/properties', data),
  updateProperty: (id: string, data: Partial<CrmProperty>) =>
    apiClient.put<CrmProperty>(`/crm/properties/${id}`, data),
  deleteProperty: (id: string) => apiClient.delete(`/crm/properties/${id}`),

  // Analytics
  getAnalytics: () => apiClient.get<CrmAnalytics>('/crm/analytics'),

  // Team Management
  getTeam: () => apiClient.get<CrmTeamResponse>('/crm/team'),
  getMemberActivity: (userId: string) =>
    apiClient.get<CrmMemberActivityResponse>(`/crm/team/${userId}/activity`),
  sendActivityPing: () =>
    apiClient.post<{ timestamp: string }>('/crm/team/activity-ping'),
  createTeamMember: (data: {
    name: string;
    email: string;
    password: string;
    role: string;
    phone?: string;
    designation?: string;
    department?: string;
    joining_date?: string;
    employment_type?: string;
    salary_amount?: number;
    salary_frequency?: string;
    payroll_eligible?: boolean;
  }) =>
    apiClient.post<any>('/crm/team', data),
  inviteTeamMember: (data: { name?: string; email: string; password?: string; role: string; phone?: string }) =>
    apiClient.post<any>('/crm/team', data),
  updateTeamMember: (
    userId: string,
    data: { action: 'suspend' | 'activate' | 'remove' | 'change_password'; reassignToUserId?: string; password?: string }
  ) => apiClient.patch<any>(`/crm/team/${userId}`, data),
  reassignLeads: (data: { from_user_id?: string; to_user_id: string; lead_ids?: string[]; unassigned_only?: boolean }) =>
    apiClient.post<any>('/crm/team/reassign', data),

  // Smart Lead Distribution & Bulk Operations
  distributeLeads: (data: {
    lead_ids?: string[];
    distribute_unassigned?: boolean;
    strategy: 'ROUND_ROBIN' | 'LOAD_BALANCED' | 'CUSTOM';
    target_user_ids?: string[];
    custom_allocations?: { user_id: string; count: number }[];
  }) => apiClient.post<{ success: boolean; total_distributed: number; summary: { userId: string; name: string; count: number }[]; message: string }>('/crm/leads/distribute', data),

  bulkUpdateLeads: (data: {
    lead_ids: string[];
    action: 'ASSIGN' | 'UNASSIGN' | 'STATUS_CHANGE' | 'MOVE_FOLDER' | 'DELETE';
    assigned_to?: string | null;
    status?: string;
    folder_id?: string | null;
  }) => apiClient.post<{ success: boolean; count: number; message: string }>('/crm/leads/bulk', data),
};
