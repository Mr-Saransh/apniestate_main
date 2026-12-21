import { apiClient } from './client';

export interface DPR {
  id: string;
  project_id?: string;
  site_id: string;
  submitted_by: string;
  report_date: string;
  summary: string;
  weather?: string | null;
  temperature?: number | null;
  start_time?: string | null;
  end_time?: string | null;
  work_completed?: string | null;
  work_in_progress?: string | null;
  tomorrow_plan?: string | null;
  completion_percentage?: number | null;
  work_completed_area?: number | null;
  reasons_for_delay?: string | null;
  safety_observations?: string | null;
  quality_observations?: string | null;
  visitor_notes?: string | null;
  remarks?: string | null;
  
  attendance_data?: any;
  materials_consumed?: any;
  material_consumptions?: Array<{
    id?: string;
    material_id: string;
    quantity: number;
    material?: {
      id: string;
      name: string;
      unit: string;
      category?: string;
    };
  }>;
  issues_faced?: any;
  photos?: any;
  resolved_photos?: Array<{
    id: string;
    url: string;
    thumbnail_url?: string;
    name?: string;
    category?: string;
    created_at?: string;
  }>;
  
  status: "DRAFT" | "SUBMITTED" | "APPROVED";
  created_at: string;
  updated_at: string;

  site?: {
    id: string;
    name: string;
    project?: { id: string; name: string };
  };
  submitter?: { id: string; name: string };
  milestone?: {
    id: string;
    name: string;
    status?: string;
    progress_percentage?: number;
    total_area?: number | null;
    completed_area?: number | null;
    area_unit?: string | null;
  };
}

export interface WeeklyReport {
  id: string;
  project_id: string;
  site_id?: string;
  generated_by: string;
  week_start_date: string;
  week_end_date: string;
  
  completed_work?: string | null;
  pending_work?: string | null;
  delay_summary?: string | null;
  major_achievements?: string | null;
  major_risks?: string | null;
  site_health?: string | null;
  
  attendance_summary?: any;
  material_consumption?: any;
  budget_impact?: number | null;
  
  status: "DRAFT" | "GENERATED" | "APPROVED";
  created_at: string;
  
  project?: { id: string; name: string };
  site?: { id: string; name: string };
  generator?: { id: string; name: string };
}

export interface SmartDprMaterialSuggestion {
  inventory_item_id: string;
  material_id: string;
  material_name: string;
  suggested_quantity: number;
  unit: string;
  available_quantity: number;
  source: "explicit" | "inferred";
  confidence: number;
  notes?: string;
}

export interface SmartDprMilestoneSuggestion {
  milestone_id: string;
  name: string;
  status: "IN_PROGRESS" | "COMPLETED";
  completion_percentage: number;
  notes?: string;
}

export interface SmartDprAnalysisResult {
  summary: string;
  work_completed: string;
  corrected_text?: string;
  work_in_progress?: string | null;
  tomorrow_plan?: string | null;
  reasons_for_delay?: string | null;
  safety_observations?: string | null;
  quality_observations?: string | null;
  weather?: string | null;
  temperature?: number | null;
  completion_percentage?: number | null;
  milestone_suggestion?: SmartDprMilestoneSuggestion | null;
  material_suggestions: SmartDprMaterialSuggestion[];
  unmatched_materials: Array<{
    material_name: string;
    quantity?: number;
    unit?: string;
    reason: string;
  }>;
  is_fallback?: boolean;
}

export interface DprConsumptionPayload {
  material_id: string;
  quantity: number;
  unit?: string | null;
  name?: string | null;
  notes?: string | null;
  source?: "explicit" | "inferred" | "manual" | null;
}

export interface CreateDprData {
  project_id?: string | null;
  site_id: string;
  date?: string | null;
  milestone_id?: string | null;
  summary: string;
  weather?: string | null;
  temperature?: number | null;
  start_time?: string | null;
  end_time?: string | null;
  work_completed?: string | null;
  work_in_progress?: string | null;
  tomorrow_plan?: string | null;
  completion_percentage?: number | null;
  work_completed_area?: number | null;
  reasons_for_delay?: string | null;
  safety_observations?: string | null;
  quality_observations?: string | null;
  visitor_notes?: string | null;
  remarks?: string | null;
  status?: "DRAFT" | "SUBMITTED" | "APPROVED";
  photos?: any;
  consumptions?: DprConsumptionPayload[] | null;
}

export interface CombinedDprReport {
  range: { start_date: string; end_date: string };
  totals: {
    total_reports: number;
    approved_reports: number;
    submitted_reports: number;
    draft_reports: number;
    total_present: number;
    total_absent: number;
    total_overtime_hours: number;
    total_photos: number;
    total_materials_entries: number;
  };
  materials_consumed: Array<{
    material_id: string;
    name: string;
    unit: string;
    total_quantity: number;
  }>;
  milestones_summary: Array<{
    id: string;
    name: string;
    status: string;
    progress_percentage: number;
    area_unit: string;
    total_area: number;
    completed_area: number;
    reported_area_in_range: number;
  }>;
  entries: Array<{
    id: string;
    report_date: string;
    site_name: string;
    project_name: string;
    submitter_name: string;
    status: string;
    summary: string;
    work_completed?: string | null;
    work_in_progress?: string | null;
    tomorrow_plan?: string | null;
    reasons_for_delay?: string | null;
    weather?: string | null;
    milestone_name?: string | null;
    work_completed_area?: number | null;
    area_unit?: string;
    completion_percentage?: number | null;
    photos_count: number;
  }>;
  photos: Array<{
    id: string;
    dpr_id: string;
    report_date: string;
    site_name: string;
    project_name: string;
    url: string;
    thumbnail_url?: string;
    name?: string;
    category?: string;
  }>;
}

export const dprApi = {
  getAll: (filters?: {
    project_id?: string;
    site_id?: string;
    date?: string;
    start_date?: string;
    end_date?: string;
    status?: string;
    limit?: number;
  }) => {
    const params = new URLSearchParams();
    if (filters?.project_id) params.append('project_id', filters.project_id);
    if (filters?.site_id) params.append('site_id', filters.site_id);
    if (filters?.date) params.append('date', filters.date);
    if (filters?.start_date) params.append('start_date', filters.start_date);
    if (filters?.end_date) params.append('end_date', filters.end_date);
    if (filters?.status) params.append('status', filters.status);
    if (filters?.limit) params.append('limit', String(filters.limit));
    return apiClient.get<DPR[]>(`/dpr?${params.toString()}`);
  },

  getCombinedReport: (filters?: {
    project_id?: string;
    site_id?: string;
    start_date?: string;
    end_date?: string;
    status?: string;
  }) => {
    const params = new URLSearchParams({ combined: 'true' });
    if (filters?.project_id) params.append('project_id', filters.project_id);
    if (filters?.site_id) params.append('site_id', filters.site_id);
    if (filters?.start_date) params.append('start_date', filters.start_date);
    if (filters?.end_date) params.append('end_date', filters.end_date);
    if (filters?.status) params.append('status', filters.status);
    return apiClient.get<CombinedDprReport>(`/dpr?${params.toString()}`);
  },

  getById: (id: string) => apiClient.get<DPR>(`/dpr/${id}`),

  create: (data: CreateDprData) => apiClient.post<DPR>('/dpr', data),

  update: (id: string, data: Partial<CreateDprData>) => apiClient.patch<DPR>(`/dpr/${id}`, data),

  delete: (id: string) => apiClient.delete<{ success: boolean }>(`/dpr/${id}`),

  // Smart DPR Voice / Text Analysis
  smartAnalyze: (data: { text: string; site_id: string; project_id?: string }) =>
    apiClient.post<SmartDprAnalysisResult>('/dpr/smart/analyze', data),

  // Fetch live inventory across the selected site & project stock pool
  getSiteInventory: (siteId: string, projectId?: string) => {
    const params = new URLSearchParams();
    if (siteId) params.set('site_id', siteId);
    if (projectId) params.set('project_id', projectId);
    params.set('include_project', 'true');
    return apiClient.get<any[]>(`/inventory?${params.toString()}`, { noCache: true });
  },

  // Weekly Reports
  getWeekly: (filters?: { project_id?: string; site_id?: string }) => {
    const params = new URLSearchParams();
    if (filters?.project_id) params.append('project_id', filters.project_id);
    if (filters?.site_id) params.append('site_id', filters.site_id);
    return apiClient.get<WeeklyReport[]>(`/dpr/weekly?${params.toString()}`);
  },

  generateWeekly: (data: { project_id: string; site_id?: string; start_date: string; end_date: string }) => 
    apiClient.post<WeeklyReport>('/dpr/weekly', data)
};
