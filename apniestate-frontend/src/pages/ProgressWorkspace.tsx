import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useProject } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import {
  BarChart2,
  Plus,
  CheckCircle2,
  Trash2,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Paperclip,
  Camera,
  Image as ImageIcon,
  AlertTriangle,
  Clock,
  FileText,
  X,
} from 'lucide-react';
import { apiClient } from '@/api/client';
import { milestonesApi, type Milestone } from '@/api/milestones';
import DprPage from '@/pages/DprPage';
import AttachmentUploader from '@/components/shared/AttachmentUploader';
import { uploadFileSmart } from '@/utils/fileUpload';

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest mb-3">{children}</p>;
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-white rounded-2xl shadow-sm border border-border ${className}`}>{children}</div>;
}

function formatMilestoneDate(raw?: string | null) {
  if (!raw) return 'No target date';
  return new Date(raw).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function SupervisorMilestoneCard({
  milestone,
  onSubmitted,
  onPreviewImage,
}: {
  milestone: Milestone;
  onSubmitted: () => Promise<void> | void;
  onPreviewImage: (url: string, name?: string) => void;
}) {
  const [completed, setCompleted] = useState(milestone.status === 'COMPLETED');
  const [workDetails, setWorkDetails] = useState(milestone.work_details || '');
  const [pendingReason, setPendingReason] = useState(milestone.pending_reason || '');
  const [problemStatement, setProblemStatement] = useState(milestone.problem_statement || '');
  const [pendingFiles, setPendingFiles] = useState<{ id: string; file: File; previewUrl: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const pendingFilesRef = useRef(pendingFiles);
  pendingFilesRef.current = pendingFiles;

  useEffect(() => {
    setCompleted(milestone.status === 'COMPLETED');
    setWorkDetails(milestone.work_details || '');
    setPendingReason(milestone.pending_reason || '');
    setProblemStatement(milestone.problem_statement || '');
  }, [milestone.id, milestone.updated_at, milestone.status, milestone.work_details, milestone.pending_reason, milestone.problem_statement]);

  useEffect(() => {
    return () => {
      pendingFilesRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, []);

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setSavedNotice(false);
    const added = Array.from(files).map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPendingFiles((prev) => [...prev, ...added]);
  };

  const removePendingFile = (id: string) => {
    setPendingFiles((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);

    try {
      for (const item of pendingFiles) {
        const uploaded = await uploadFileSmart(item.file, {
          entityType: 'MILESTONE',
          entityId: milestone.id,
        });
        const attRes = await apiClient.post('/attachments', {
          entity_type: 'MILESTONE',
          entity_id: milestone.id,
          category: 'Milestone Site Photo',
          file_name: uploaded.fileName || item.file.name,
          original_name: item.file.name,
          mime_type: uploaded.mimeType,
          file_size: uploaded.fileSize || item.file.size,
          image_width: uploaded.width ?? null,
          image_height: uploaded.height ?? null,
          cloudinary_public_id: uploaded.publicId || null,
          secure_url: uploaded.secureUrl,
          thumbnail_url: uploaded.secureUrl,
        });
        if (!attRes.success) {
          throw new Error((attRes as any)?.error || 'Failed to save uploaded photo.');
        }
      }

      const res = await milestonesApi.update(milestone.id, {
        status: completed ? 'COMPLETED' : 'PENDING',
        progress_percentage: completed ? 100 : (milestone.status === 'COMPLETED' ? 0 : milestone.progress_percentage || 0),
        work_details: workDetails.trim() || null,
        pending_reason: pendingReason.trim() || null,
        problem_statement: problemStatement.trim() || null,
      });

      if (!res.success) {
        throw new Error('Failed to submit milestone update.');
      }

      pendingFiles.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPendingFiles([]);
      setSavedNotice(true);
      apiClient.clearCache('/milestones');
      apiClient.clearCache('/project-summary');
      window.dispatchEvent(new Event('apni:data-updated'));
      await onSubmitted();
    } catch (err: any) {
      setError(err?.message || 'Failed to submit milestone update.');
    } finally {
      setSaving(false);
    }
  };

  const savedImages = (milestone.attachments || []).filter((a) => !a.mime_type || a.mime_type.startsWith('image/'));

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-border shadow-xs p-4 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold text-sm text-foreground">{milestone.name}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Target: {formatMilestoneDate(milestone.target_date)}</p>
        </div>
        <span
          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
            milestone.status === 'COMPLETED'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-700 border-amber-200'
          }`}
        >
          {milestone.status === 'COMPLETED' ? 'Completed' : 'Pending'}
        </span>
      </div>

      {/* Completion Tick */}
      <label className="flex items-center gap-3 p-3 rounded-xl border border-border bg-slate-50/70 cursor-pointer hover:bg-slate-100/70 transition-colors">
        <input
          type="checkbox"
          checked={completed}
          onChange={(e) => {
            setCompleted(e.target.checked);
            setSavedNotice(false);
          }}
          className="size-4.5 rounded border-slate-300 text-[#2648E7] focus:ring-[#2648E7] cursor-pointer"
        />
        <span className="text-sm font-semibold text-foreground">Mark Milestone Completed</span>
      </label>

      {/* Work Details */}
      <div>
        <label className="block text-xs font-bold text-slate-700 mb-1.5">Work Details</label>
        <input
          type="text"
          value={workDetails}
          onChange={(e) => {
            setWorkDetails(e.target.value);
            setSavedNotice(false);
          }}
          placeholder="Add a short description of the completed work..."
          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2648E7] focus:ring-2 focus:ring-[#2648E7]/15"
        />
      </div>

      {/* Photo Upload */}
      <div className="space-y-2.5">
        <label className="block text-xs font-bold text-slate-700">Photo Upload</label>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#2648E7]/10 text-[#2648E7] text-xs font-bold cursor-pointer hover:bg-[#2648E7]/15 transition-colors">
            <Camera size={14} /> Click Photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 transition-colors">
            <ImageIcon size={14} /> Choose Photos
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {(savedImages.length > 0 || pendingFiles.length > 0) && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
            {savedImages.map((att) => (
              <button
                key={att.id}
                type="button"
                onClick={() => onPreviewImage(att.secure_url, att.original_name || att.file_name)}
                className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100 group cursor-pointer"
              >
                <img src={att.thumbnail_url || att.secure_url} alt={att.original_name || att.file_name} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
              </button>
            ))}
            {pendingFiles.map((item) => (
              <div key={item.id} className="relative aspect-square rounded-xl overflow-hidden border-2 border-[#2648E7]/40 bg-slate-100">
                <img src={item.previewUrl} alt={item.file.name} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => removePendingFile(item.id)}
                  className="absolute top-1 right-1 size-5 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                  aria-label="Remove selected photo"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pending Reason & Problem Statement large boxes */}
      <div className="space-y-3 pt-1">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">Pending Reason (Optional)</label>
          <textarea
            rows={3}
            value={pendingReason}
            onChange={(e) => {
              setPendingReason(e.target.value);
              setSavedNotice(false);
            }}
            placeholder="If the work is not completed within the given deadline, mention the reason here..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15 resize-y min-h-[84px]"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">Problem Statement (Optional)</label>
          <textarea
            rows={3}
            value={problemStatement}
            onChange={(e) => {
              setProblemStatement(e.target.value);
              setSavedNotice(false);
            }}
            placeholder="If any problem occurs during the work, briefly describe it here..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15 resize-y min-h-[84px]"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        {savedNotice ? (
          <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
            <CheckCircle2 size={14} /> Update submitted
          </span>
        ) : (
          <span />
        )}
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-[#2648E7] text-white text-sm font-bold hover:bg-[#1a35b3] disabled:opacity-50 flex items-center gap-2 cursor-pointer transition-colors"
        >
          {saving ? <><Loader2 size={15} className="animate-spin" /> Submitting...</> : 'Submit'}
        </button>
      </div>
    </form>
  );
}

export default function ProgressWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeProjectId } = useProject();
  const { user } = useAuth();
  const isSupervisor = user?.role === 'SITE_SUPERVISOR';
  const canManageMilestones = ['ADMIN', 'BUILDER', 'PROJECT_MANAGER'].includes(user?.role || '');

  const rawTab = searchParams.get('tab') || 'timeline';
  const view = rawTab === 'milestones' ? 'timeline' : rawTab === 'dpr' || rawTab === 'calendar' ? rawTab : 'timeline';

  useEffect(() => {
    if (searchParams.get('action') === 'dpr') {
      const next = new URLSearchParams(searchParams);
      next.set('tab', 'dpr');
      next.set('action', 'create');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [dprs, setDprs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals
  const [showAddMilestone, setShowAddMilestone] = useState(false);
  const [attachmentMilestone, setAttachmentMilestone] = useState<Milestone | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ url: string; name?: string } | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  // Calendar View Date & Month navigation
  const [viewDate, setViewDate] = useState(new Date());
  const monthScrollRef = useRef<HTMLDivElement>(null);

  // Add Milestone Form (Simple: Name, Target Date, Description)
  const [mName, setMName] = useState('');
  const [mPlannedEndDate, setMPlannedEndDate] = useState('');
  const [mDescription, setMDescription] = useState('');
  const [isCreatingMilestone, setIsCreatingMilestone] = useState(false);

  const fetchData = async (showSpinner = true) => {
    if (!activeProjectId) return;
    try {
      if (showSpinner) setLoading(true);
      const [milestonesRes, dprsRes] = await Promise.all([
        milestonesApi.getAll(activeProjectId),
        apiClient.get<any>(`/dpr?project_id=${activeProjectId}`),
      ]);

      if (milestonesRes.success && milestonesRes.data) {
        setMilestones(milestonesRes.data);
      }
      if (dprsRes.success) setDprs(Array.isArray(dprsRes.data) ? dprsRes.data : []);
    } catch (err) {
      console.error(err);
    } finally {
      if (showSpinner) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(true);
  }, [activeProjectId]);

  useEffect(() => {
    const onRefresh = () => {
      if (activeProjectId) void fetchData(false);
    };
    window.addEventListener('apni:data-updated', onRefresh);
    return () => window.removeEventListener('apni:data-updated', onRefresh);
  }, [activeProjectId]);

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    const plannedEnd = mPlannedEndDate;
    if (!activeProjectId || !mName.trim() || !plannedEnd) return;
    try {
      setIsCreatingMilestone(true);
      await milestonesApi.create({
        project_id: activeProjectId,
        name: mName.trim(),
        description: mDescription.trim() || null,
        planned_end_date: plannedEnd,
        target_date: plannedEnd,
      });
      setShowAddMilestone(false);
      setMName('');
      setMPlannedEndDate('');
      setMDescription('');
      apiClient.clearCache('/milestones');
      apiClient.clearCache('/project-summary');
      window.dispatchEvent(new Event('apni:data-updated'));
      fetchData(false);
    } catch {
      alert('Failed to create milestone');
    } finally {
      setIsCreatingMilestone(false);
    }
  };

  const handleStatusChange = async (milestone: Milestone, newStatus: Milestone['status']) => {
    try {
      await milestonesApi.update(milestone.id, {
        status: newStatus,
        progress_percentage: newStatus === 'COMPLETED' ? 100 : 0,
      });
      apiClient.clearCache('/milestones');
      apiClient.clearCache('/project-summary');
      window.dispatchEvent(new Event('apni:data-updated'));
      fetchData(false);
    } catch (err) {
      console.error('Failed to update milestone status:', err);
      alert('Failed to update status');
    }
  };

  const handleDeleteMilestone = async (id: string) => {
    if (!confirm('Are you sure you want to delete this milestone?')) return;
    try {
      await milestonesApi.delete(id);
      apiClient.clearCache('/milestones');
      apiClient.clearCache('/project-summary');
      window.dispatchEvent(new Event('apni:data-updated'));
      fetchData(false);
    } catch {
      alert('Failed to delete milestone');
    }
  };



  const handleDateClick = (date: Date) => {
    setSelectedDate(date);
  };

  // Calendar logic for horizontally scrollable multi-month view
  const today = new Date();
  const viewMonth = viewDate.getMonth();
  const viewYear = viewDate.getFullYear();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  
  const calendarDays = [];
  for (let i = 0; i < firstDayOfMonth; i++) calendarDays.push(null);
  for (let i = 1; i <= daysInMonth; i++) calendarDays.push(new Date(viewYear, viewMonth, i));

  // Generate 16 months for horizontal scroll selector (-2 past months to +13 future months)
  const monthsList = useMemo(() => {
    const list = [];
    const now = new Date();
    for (let i = -2; i <= 13; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const mCount = milestones.filter(m => {
        const md = new Date(m.target_date);
        return md.getFullYear() === d.getFullYear() && md.getMonth() === d.getMonth();
      }).length;
      list.push({
        date: d,
        label: d.toLocaleString('default', { month: 'short', year: 'numeric' }),
        fullLabel: d.toLocaleString('default', { month: 'long', year: 'numeric' }),
        year: d.getFullYear(),
        month: d.getMonth(),
        milestoneCount: mCount,
        isCurrent: d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(),
        isSelected: d.getFullYear() === viewYear && d.getMonth() === viewMonth,
      });
    }
    return list;
  }, [milestones, viewYear, viewMonth]);

  const goToPrevMonth = () => {
    setViewDate(new Date(viewYear, viewMonth - 1, 1));
  };

  const goToNextMonth = () => {
    setViewDate(new Date(viewYear, viewMonth + 1, 1));
  };

  const goToMonth = (d: Date) => {
    setViewDate(d);
  };

  const goToToday = () => {
    const now = new Date();
    setViewDate(now);
    setSelectedDate(now);
  };

  // DPRs for selected date
  const dprsForSelectedDate = selectedDate ? dprs.filter(d => {
    const dDate = new Date(d.report_date);
    return dDate.getFullYear() === selectedDate.getFullYear() && 
           dDate.getMonth() === selectedDate.getMonth() && 
           dDate.getDate() === selectedDate.getDate();
  }) : [];

  // Milestones for selected date
  const milestonesForSelectedDate = selectedDate ? milestones.filter(m => {
    const md = new Date(m.target_date);
    return md.getFullYear() === selectedDate.getFullYear() && 
           md.getMonth() === selectedDate.getMonth() && 
           md.getDate() === selectedDate.getDate();
  }) : [];

  if (!activeProjectId) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
        <BarChart2 size={48} className="text-muted-foreground opacity-40 mb-4" />
        <h2 className="text-xl font-bold text-foreground">No Project Selected</h2>
        <p className="text-sm text-muted-foreground mt-2 max-w-xs">Please select a project from the top bar to view progress.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-background relative">
      <div className="bg-white border-b border-border px-4 pt-4 pb-0 shrink-0 sticky top-0 z-10">
        <h2 className="text-base font-bold text-foreground mb-3" style={{ fontFamily: "var(--font-display)" }}>Progress Tracking</h2>
        <div className="flex gap-0 overflow-x-auto no-scrollbar">
          {[
            { id: 'timeline', label: 'Timeline & Milestones' },
            { id: 'dpr', label: 'Daily Progress (DPR)' },
            { id: 'calendar', label: 'Calendar & Schedule' },
          ].map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setSearchParams({ tab: id }, { replace: true })}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === id ? "border-[#2648E7] text-[#2648E7]" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {view === 'dpr' ? (
          <div className="max-w-5xl mx-auto px-4 py-5">
            <DprPage embedded />
          </div>
        ) : (
        <div className="max-w-2xl mx-auto px-4 py-5 space-y-6">
          {loading ? (
            <div className="text-center py-10 text-muted-foreground">Loading progress data...</div>
          ) : view === "timeline" ? (
            <>
              <div className="flex justify-between items-center mb-4">
                <SectionLabel>Milestones</SectionLabel>
                {canManageMilestones && (
                  <button
                    onClick={() => {
                      setMName('');
                      setMPlannedEndDate('');
                      setMDescription('');
                      setShowAddMilestone(true);
                    }}
                    className="text-xs font-bold bg-[#2648E7] text-white px-3.5 py-2 rounded-xl flex items-center gap-1.5 hover:bg-[#1a35b3] transition-colors cursor-pointer shadow-xs"
                  >
                    <Plus size={14} /> Add Milestone
                  </button>
                )}
              </div>

              {milestones.length === 0 ? (
                <div className="text-center p-6 bg-white rounded-xl border border-border text-sm text-muted-foreground">
                  No milestones defined yet.
                </div>
              ) : isSupervisor ? (
                <div className="space-y-4">
                  {milestones.map((m) => (
                    <SupervisorMilestoneCard
                      key={m.id}
                      milestone={m}
                      onSubmitted={() => fetchData(false)}
                      onPreviewImage={(url, name) => setLightboxPhoto({ url, name })}
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-0">
                  {milestones.map((m, i) => {
                    const imageAttachments = (m.attachments || []).filter((a) => !a.mime_type || a.mime_type.startsWith('image/'));
                    const docAttachments = (m.attachments || []).filter((a) => a.mime_type && !a.mime_type.startsWith('image/'));
                    const isCompleted = m.status === 'COMPLETED';
                    return (
                      <div key={m.id} className="flex gap-4">
                        <div className="flex flex-col items-center">
                          <div
                            className={`size-5 rounded-full border-2 mt-1.5 shrink-0 ${
                              isCompleted ? 'bg-emerald-500 border-emerald-500' : 'bg-white border-slate-300'
                            }`}
                          />
                          {i < milestones.length - 1 && (
                            <div
                              className={`w-0.5 flex-1 my-1 ${isCompleted ? 'bg-emerald-500' : 'bg-gray-100'}`}
                              style={{ minHeight: 36 }}
                            />
                          )}
                        </div>
                        <div className="flex-1 pb-4 min-w-0">
                          <div className="rounded-2xl p-4 border border-border bg-white shadow-2xs space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="font-bold text-sm text-foreground">{m.name}</p>
                                  <span
                                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                      isCompleted
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-amber-50 text-amber-700 border-amber-200'
                                    }`}
                                  >
                                    {isCompleted ? 'Completed' : 'Pending'}
                                  </span>
                                </div>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  Target: {formatMilestoneDate(m.target_date)}
                                </p>
                                {m.description && (
                                  <p className="text-xs text-slate-600 mt-1.5">{m.description}</p>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(m, isCompleted ? 'PENDING' : 'COMPLETED')}
                                  className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                                    isCompleted
                                      ? 'text-slate-600 hover:bg-slate-100 border-border'
                                      : 'text-emerald-700 hover:bg-emerald-50 border-emerald-300'
                                  }`}
                                >
                                  {isCompleted ? 'Mark Pending' : 'Mark Completed'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setAttachmentMilestone(m)}
                                  className="text-xs font-semibold text-slate-700 hover:bg-slate-100 px-2.5 py-1.5 rounded-lg border border-border flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Paperclip size={13} />
                                  <span>Photos{m.attachments?.length ? ` (${m.attachments.length})` : ''}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMilestone(m.id)}
                                  className="p-1.5 hover:bg-rose-50 text-muted-foreground hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                                  title="Delete milestone"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>

                            {m.work_details && (
                              <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs text-slate-700 space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-slate-900">Work Details</span>
                                  {m.supervisor_submitted_at && (
                                    <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                                      <Clock size={10} /> {formatMilestoneDate(m.supervisor_submitted_at)}
                                    </span>
                                  )}
                                </div>
                                <p>{m.work_details}</p>
                              </div>
                            )}

                            {(imageAttachments.length > 0 || docAttachments.length > 0) && (
                              <div className="space-y-1.5">
                                {imageAttachments.length > 0 && (
                                  <div className="flex flex-wrap gap-2">
                                    {imageAttachments.map((att) => (
                                      <button
                                        key={att.id}
                                        type="button"
                                        onClick={() => setLightboxPhoto({ url: att.secure_url, name: att.original_name || att.file_name })}
                                        className="size-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:opacity-90 cursor-pointer"
                                      >
                                        <img src={att.thumbnail_url || att.secure_url} alt={att.original_name || att.file_name} className="w-full h-full object-cover" />
                                      </button>
                                    ))}
                                  </div>
                                )}
                                {docAttachments.length > 0 && (
                                  <div className="flex flex-wrap gap-2">
                                    {docAttachments.map((att) => (
                                      <a
                                        key={att.id}
                                        href={att.secure_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 text-xs text-[#2648E7] hover:underline bg-blue-50 px-2 py-1 rounded-md"
                                      >
                                        <FileText size={12} /> {att.original_name || att.file_name}
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}

                            {m.pending_reason && (
                              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-950">
                                <span className="font-bold">Pending Reason:</span> {m.pending_reason}
                              </div>
                            )}

                            {m.problem_statement && (
                              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-950 flex items-start gap-2">
                                <AlertTriangle size={14} className="text-rose-600 shrink-0 mt-0.5" />
                                <div>
                                  <span className="font-bold">Problem Statement:</span> {m.problem_statement}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              {/* Horizontally Scrollable Month Strip */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <SectionLabel>Select Month & Target Timeline</SectionLabel>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={goToToday}
                      className="text-xs font-bold px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/80 text-foreground transition-colors"
                    >
                      Today
                    </button>
                    <button
                      onClick={goToNextMonth}
                      className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[#2648E7]/10 hover:bg-[#2648E7]/20 text-[#2648E7] transition-colors flex items-center gap-1"
                    >
                      Next Month <ChevronRight size={13} />
                    </button>
                  </div>
                </div>

                {/* Horizontal Scroll Month Bar */}
                <div 
                  ref={monthScrollRef}
                  className="flex gap-2 overflow-x-auto pb-2 scroll-smooth no-scrollbar"
                  style={{ scrollSnapType: 'x mandatory' }}
                >
                  {monthsList.map((mItem, idx) => (
                    <button
                      key={idx}
                      onClick={() => goToMonth(mItem.date)}
                      style={{ scrollSnapAlign: 'start' }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition-all flex items-center gap-1.5 border ${
                        mItem.isSelected
                          ? "bg-[#2648E7] text-white border-[#2648E7] shadow-md shadow-[#2648E7]/30"
                          : mItem.isCurrent
                          ? "bg-white text-[#2648E7] border-[#2648E7]/40 hover:bg-[#2648E7]/5"
                          : "bg-white text-muted-foreground border-border hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      <span>{mItem.label}</span>
                      {mItem.milestoneCount > 0 && (
                        <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                          mItem.isSelected ? "bg-white/20 text-white" : "bg-amber-100 text-amber-800"
                        }`}>
                          {mItem.milestoneCount} 🏁
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Main Month Calendar Card */}
              <Card className="p-5">
                {/* Month Navigator Header */}
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-border">
                  <button
                    onClick={goToPrevMonth}
                    className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                    title="Previous Month"
                  >
                    <ChevronLeft size={18} />
                  </button>

                  <div className="text-center">
                    <h3 className="text-base font-extrabold text-foreground">
                      {viewDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                    </h3>
                    <p className="text-[11px] text-muted-foreground font-medium">
                      {milestones.filter(m => {
                        const md = new Date(m.target_date);
                        return md.getFullYear() === viewYear && md.getMonth() === viewMonth;
                      }).length} milestone(s) scheduled this month
                    </p>
                  </div>

                  <button
                    onClick={goToNextMonth}
                    className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                    title="Next Month"
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>

                {/* Weekday headers */}
                <div className="grid grid-cols-7 gap-1 mb-2">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                    <p key={d} className="text-[11px] font-bold text-muted-foreground text-center py-1">{d}</p>
                  ))}
                </div>

                {/* Day Cells Grid */}
                <div className="grid grid-cols-7 gap-1">
                  {calendarDays.map((date, idx) => {
                    if (!date) return <div key={`empty-${idx}`} className="aspect-square" />;
                    
                    const isToday = date.getDate() === today.getDate() && date.getMonth() === today.getMonth() && date.getFullYear() === today.getFullYear();
                    const isSelected = selectedDate && date.getDate() === selectedDate.getDate() && date.getMonth() === selectedDate.getMonth() && date.getFullYear() === selectedDate.getFullYear();
                    
                    // Check if milestone target is this date
                    const hasMilestone = milestones.some(m => {
                      const md = new Date(m.target_date);
                      return md.getDate() === date.getDate() && md.getMonth() === date.getMonth() && md.getFullYear() === date.getFullYear();
                    });
                    
                    // Check if DPR exists
                    const hasLog = dprs.some(d => {
                      const dd = new Date(d.report_date);
                      return dd.getDate() === date.getDate() && dd.getMonth() === date.getMonth() && dd.getFullYear() === date.getFullYear();
                    });

                    return (
                      <button
                        key={idx}
                        onClick={() => handleDateClick(date)}
                        className={`aspect-square rounded-xl flex flex-col items-center justify-center text-sm font-semibold relative gap-0.5 transition-all ${
                          isSelected ? "ring-2 ring-[#2648E7] ring-offset-2 scale-105 z-10 font-bold" : ""
                        } ${
                          isToday ? "bg-[#2648E7] text-white shadow-md shadow-[#2648E7]/20" :
                          hasMilestone ? "bg-amber-50 text-amber-800 border border-amber-200" :
                          hasLog ? "bg-indigo-50 text-indigo-800 border border-indigo-200" :
                          "text-foreground hover:bg-muted/70"
                        }`}
                      >
                        <span>{date.getDate()}</span>
                        <div className="flex gap-0.5">
                          {hasLog && !isToday && <span className="size-1.5 rounded-full bg-indigo-500" />}
                          {hasMilestone && !isToday && <span className="size-1.5 rounded-full bg-amber-500" />}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Legend */}
                <div className="flex items-center gap-5 mt-5 pt-4 border-t border-border justify-center flex-wrap">
                  <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-indigo-500" /><p className="text-xs text-muted-foreground font-medium">DPR Logged</p></div>
                  <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-amber-500" /><p className="text-xs text-muted-foreground font-medium">Milestone Target</p></div>
                  <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-[#2648E7]" /><p className="text-xs text-muted-foreground font-medium">Today</p></div>
                </div>
              </Card>

              {/* Selected Date Activity & Add Milestone Action */}
              {selectedDate && (
                <div className="mt-6 animate-in fade-in slide-in-from-bottom-4 duration-300 space-y-4">
                  <div className="flex items-center justify-between">
                    <SectionLabel>
                      Schedule on {selectedDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </SectionLabel>
                    {canManageMilestones && (
                      <button
                        onClick={() => {
                          const offsetDate = new Date(selectedDate.getTime() - (selectedDate.getTimezoneOffset() * 60000));
                          setMPlannedEndDate(offsetDate.toISOString().split('T')[0]);
                          setShowAddMilestone(true);
                        }}
                        className="text-xs font-bold px-3 py-1.5 bg-[#2648E7] hover:bg-[#1a35b3] text-white rounded-lg transition-colors flex items-center gap-1 shadow-sm"
                      >
                        <Plus size={13} /> Set Milestone for this Date
                      </button>
                    )}
                  </div>
                  
                  <div className="space-y-4">
                    {/* Milestones on Selected Date */}
                    {milestonesForSelectedDate.length > 0 ? (
                      <div className="space-y-3">
                        {milestonesForSelectedDate.map(m => (
                          <div key={m.id} className={`rounded-xl px-4 py-3 border ${m.status === 'COMPLETED' ? "bg-emerald-50/50 border-emerald-100" : "bg-amber-50/50 border-amber-100"}`}>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className={`size-2 rounded-full ${m.status === 'COMPLETED' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                                <p className="font-semibold text-sm text-foreground">{m.name}</p>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold tracking-wider uppercase text-muted-foreground bg-white px-2 py-1 rounded-md border border-border shadow-sm">
                                  {m.status === 'COMPLETED' ? 'Completed' : 'Pending'}
                                </span>
                                {canManageMilestones && (
                                  <button onClick={() => handleDeleteMilestone(m.id)} className="p-1 hover:bg-red-50 text-muted-foreground hover:text-red-500 rounded-lg transition-colors">
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : canManageMilestones ? (
                      <button 
                        onClick={() => {
                          const offsetDate = new Date(selectedDate.getTime() - (selectedDate.getTimezoneOffset() * 60000));
                          setMPlannedEndDate(offsetDate.toISOString().split('T')[0]);
                          setShowAddMilestone(true);
                        }}
                        className="w-full border-2 border-dashed border-border rounded-xl p-5 flex flex-col items-center justify-center gap-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors group bg-white"
                      >
                        <div className="bg-primary/10 p-2.5 rounded-full shadow-sm group-hover:scale-110 transition-transform">
                          <Plus size={18} className="text-[#2648E7]" />
                        </div>
                        <span className="text-sm font-semibold">No milestone set for this date. Click to schedule!</span>
                      </button>
                    ) : (
                      <div className="rounded-xl border border-border bg-white p-4 text-xs text-muted-foreground text-center">
                        No milestones scheduled for this date.
                      </div>
                    )}

                    {/* DPRs Section */}
                    {dprsForSelectedDate.length > 0 && (
                      <div className="space-y-3 mt-4">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Daily Logs on this Date</p>
                        {dprsForSelectedDate.map(dpr => (
                          <div key={dpr.id} className="border border-border rounded-xl p-4 bg-white shadow-sm">
                            <div className="flex items-start justify-between mb-2">
                              <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-1 rounded-md border border-indigo-100 uppercase tracking-wider">DPR Log</span>
                              <span className="text-xs font-medium text-muted-foreground">{dpr.site?.name}</span>
                            </div>
                            <p className="text-sm font-medium text-foreground mb-3">{dpr.summary}</p>
                            
                            {dpr.milestone_id && (
                              <div className="bg-muted p-2 rounded-lg mb-3">
                                <p className="text-xs font-medium text-foreground">Updated milestone by <span className="font-bold text-emerald-600">{dpr.completion_percentage}%</span></p>
                              </div>
                            )}

                            {dpr.photos?.length > 0 && (
                              <div className="mt-3">
                                <img src={dpr.photos[0]} alt="Progress" className="w-full h-40 object-cover rounded-lg border border-border" />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Add Milestone Modal (Simple & Clean) */}
      {showAddMilestone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h3 className="font-bold text-lg">Add Milestone</h3>
              <button onClick={() => setShowAddMilestone(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X size={18} /></button>
            </div>
            <form onSubmit={handleAddMilestone} className="p-4 space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-1.5">Milestone Name *</label>
                <input
                  required
                  value={mName}
                  onChange={e => setMName(e.target.value)}
                  className="w-full bg-muted border border-transparent rounded-xl px-4 py-2.5 text-sm outline-none focus:border-[#2648E7] focus:bg-white"
                  placeholder="e.g. Ground Floor Slab"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1.5">Target Date *</label>
                <input
                  required
                  type="date"
                  value={mPlannedEndDate}
                  onChange={e => setMPlannedEndDate(e.target.value)}
                  className="w-full bg-muted border border-transparent rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#2648E7] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1.5">Description (Optional)</label>
                <textarea
                  rows={2}
                  value={mDescription}
                  onChange={e => setMDescription(e.target.value)}
                  className="w-full bg-muted border border-transparent rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#2648E7] focus:bg-white"
                  placeholder="Brief milestone scope or notes..."
                />
              </div>
              <div className="pt-2 flex justify-end">
                <button disabled={isCreatingMilestone} type="submit" className="bg-[#2648E7] text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-md hover:bg-[#1a35b3] disabled:opacity-50 flex items-center gap-2 cursor-pointer">
                  {isCreatingMilestone ? <><Loader2 size={16} className="animate-spin" /> Creating...</> : "Create Milestone"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Milestone Photos & Files Modal */}
      {attachmentMilestone && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl w-full max-w-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start gap-3">
              <div>
                <h2 className="text-lg font-bold text-foreground">{attachmentMilestone.name}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Upload stage photos, drawings, or inspection sheets for this milestone
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAttachmentMilestone(null);
                  fetchData(false);
                }}
                className="p-1.5 hover:bg-muted rounded-lg text-muted-foreground cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <AttachmentUploader
              entityType="MILESTONE"
              entityId={attachmentMilestone.id}
              category="Milestone Photo / Doc"
              onChanged={() => {
                apiClient.clearCache('/milestones');
                fetchData(false);
              }}
            />
          </div>
        </div>
      )}

      {/* Photo Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div className="w-full max-w-3xl flex items-center justify-between text-white mb-3" onClick={(e) => e.stopPropagation()}>
            <span className="text-sm font-semibold truncate">{lightboxPhoto.name || 'Site Photo'}</span>
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20"
            >
              <X size={18} />
            </button>
          </div>
          <img
            src={lightboxPhoto.url}
            alt={lightboxPhoto.name || 'Milestone photo'}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-full rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
