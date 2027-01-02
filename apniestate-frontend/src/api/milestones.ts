import { apiClient } from './client';

export interface MilestoneAttachment {
  id: string;
  file_name: string;
  original_name?: string | null;
  secure_url: string;
  thumbnail_url?: string | null;
  mime_type: string;
  category?: string | null;
  created_at?: string;
}

export interface Milestone {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  target_date: string;
  actual_date: string | null;
  planned_start_date?: string | null;
  planned_end_date?: string | null;
  actual_start_date?: string | null;
  actual_end_date?: string | null;
  schedule_status?: 'AHEAD' | 'ON_TIME' | 'DELAYED' | 'ON_TRACK' | 'AT_RISK' | 'PENDING';
  scheduleStatus?: 'AHEAD' | 'ON_TIME' | 'DELAYED' | 'ON_TRACK' | 'AT_RISK' | 'PENDING';
  days_variance?: number;
  daysVariance?: number;
  weight: number | null;
  progress_percentage?: number;
  total_area?: number | null;
  completed_area?: number | null;
  area_unit?: string | null;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'DELAYED';
  work_details?: string | null;
  pending_reason?: string | null;
  problem_statement?: string | null;
  supervisor_submitted_at?: string | null;
  attachments?: MilestoneAttachment[];
  created_at: string;
  updated_at: string;
}

export interface CreateMilestoneData {
  project_id: string;
  name: string;
  description?: string | null;
  target_date?: string;
  planned_start_date?: string | null;
  planned_end_date?: string | null;
  actual_start_date?: string | null;
  actual_end_date?: string | null;
  weight?: number | null;
  progress_percentage?: number;
  total_area?: number | null;
  completed_area?: number | null;
  area_unit?: string | null;
  status?: Milestone['status'];
}

export interface UpdateMilestoneData {
  name?: string;
  description?: string | null;
  target_date?: string;
  planned_start_date?: string | null;
  planned_end_date?: string | null;
  actual_start_date?: string | null;
  actual_end_date?: string | null;
  weight?: number | null;
  progress_percentage?: number;
  total_area?: number | null;
  completed_area?: number | null;
  area_unit?: string | null;
  status?: Milestone['status'];
  actual_date?: string | null;
  work_details?: string | null;
  pending_reason?: string | null;
  problem_statement?: string | null;
}

export const milestonesApi = {
  getAll: (projectId?: string) => 
    apiClient.get<Milestone[]>(projectId ? `/milestones?project_id=${projectId}` : '/milestones'),

  getById: (id: string) => 
    apiClient.get<Milestone>(`/milestones/${id}`),

  create: (data: CreateMilestoneData) =>
    apiClient.post<Milestone>('/milestones', data),

  update: (id: string, data: UpdateMilestoneData) =>
    apiClient.patch<Milestone>(`/milestones/${id}`, data),

  delete: (id: string) => 
    apiClient.delete(`/milestones/${id}`),
};
