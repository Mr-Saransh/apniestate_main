import React, { useState, useEffect, useMemo, type FormEvent } from 'react';
import {
  MessageSquarePlus,
  Send,
  ShieldAlert,
  CheckCircle2,
  Clock,
  XCircle,
  Search,
  Paperclip,
  ExternalLink,
  Pencil,
  Trash2,
  EyeOff,
  X,
  MessageSquare,
} from 'lucide-react';
import {
  employeeReportsApi,
  type EmployeeReportCategory,
  type EmployeeReportItem,
  type EmployeeReportPriority,
  type EmployeeReportStatus,
} from '@/api/employeeReports';
import { apiClient } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { useProject } from '@/context/ProjectContext';
import { isAdminRole } from '@/utils/rbac';
import { formatRoleLabel } from '@/utils/roleLabels';

const CATEGORY_OPTIONS: { id: EmployeeReportCategory; label: string }[] = [
  { id: 'ISSUE', label: 'Site / Work Issue' },
  { id: 'MISTAKE_CORRECTION', label: 'Mistake Correction Request' },
  { id: 'SAFETY', label: 'Safety Concern' },
  { id: 'MATERIAL', label: 'Material / Vendor Issue' },
  { id: 'FINANCE_QUERY', label: 'Expense / Payment Query' },
  { id: 'HR_GRIEVANCE', label: 'HR / Workplace' },
  { id: 'CRM_ESCALATION', label: 'Sales / Client Escalation' },
  { id: 'FEEDBACK', label: 'Suggestion / Feedback' },
  { id: 'OTHER', label: 'Other' },
];

const PRIORITY_STYLES: Record<EmployeeReportPriority, { label: string; cls: string }> = {
  LOW: { label: 'Low', cls: 'bg-slate-100 text-slate-600' },
  NORMAL: { label: 'Normal', cls: 'bg-blue-50 text-blue-700' },
  HIGH: { label: 'High', cls: 'bg-amber-50 text-amber-800 border border-amber-200' },
  URGENT: { label: 'Urgent', cls: 'bg-rose-50 text-rose-700 border border-rose-200' },
};

const STATUS_STYLES: Record<EmployeeReportStatus, { label: string; cls: string }> = {
  OPEN: { label: 'Open', cls: 'bg-amber-50 text-amber-800 border border-amber-200' },
  IN_REVIEW: { label: 'In Review', cls: 'bg-blue-50 text-blue-700 border border-blue-200' },
  RESOLVED: { label: 'Resolved', cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  DISMISSED: { label: 'Closed', cls: 'bg-slate-100 text-slate-600 border border-slate-200' },
};

export default function EmployeeReportsPage() {
  const { user } = useAuth();
  const { projects, activeProjectId } = useProject();
  const isBuilder = isAdminRole(user);

  const [reports, setReports] = useState<EmployeeReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | EmployeeReportStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | EmployeeReportCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Create / Edit Report Modal (Employee or Admin mistake edit)
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [editingReport, setEditingReport] = useState<EmployeeReportItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<EmployeeReportCategory>('ISSUE');
  const [priority, setPriority] = useState<EmployeeReportPriority>('NORMAL');
  const [projectId, setProjectId] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [existingAttachmentUrl, setExistingAttachmentUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Builder Reply / Review Modal
  const [reviewTarget, setReviewTarget] = useState<EmployeeReportItem | null>(null);
  const [reviewStatus, setReviewStatus] = useState<EmployeeReportStatus>('IN_REVIEW');
  const [builderReply, setBuilderReply] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  const loadReports = async () => {
    try {
      setLoading(true);
      const res = await employeeReportsApi.list({
        status: statusFilter,
        category: categoryFilter,
      });
      if (res.data?.reports) {
        setReports(res.data.reports);
      }
    } catch (err) {
      console.error('Failed to load employee reports:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReports();
  }, [statusFilter, categoryFilter]);

  const openNewReport = () => {
    setEditingReport(null);
    setTitle('');
    setDescription('');
    setCategory('ISSUE');
    setPriority('NORMAL');
    setProjectId(activeProjectId || '');
    setIsAnonymous(false);
    setAttachmentFile(null);
    setExistingAttachmentUrl(null);
    setFormError('');
    setShowComposeModal(true);
  };

  const openEditReport = (item: EmployeeReportItem) => {
    setEditingReport(item);
    setTitle(item.title);
    setDescription(item.description);
    setCategory(item.category);
    setPriority(item.priority);
    setProjectId(item.project_id || '');
    setIsAnonymous(item.is_anonymous);
    setAttachmentFile(null);
    setExistingAttachmentUrl(item.attachment_url || null);
    setFormError('');
    setShowComposeModal(true);
  };

  const handleComposeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (title.trim().length < 3 || description.trim().length < 5) {
      setFormError('Please add a clear subject and description.');
      return;
    }

    setSubmitting(true);
    try {
      let attachmentUrl = existingAttachmentUrl;
      if (attachmentFile) {
        const fd = new FormData();
        fd.append('file', attachmentFile);
        const upRes: any = await apiClient.upload('/cloudinary/upload', fd);
        attachmentUrl = upRes?.result?.secure_url || upRes?.data?.secure_url || upRes?.url || attachmentUrl;
      }

      if (editingReport) {
        await employeeReportsApi.update(editingReport.id, {
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          project_id: projectId || null,
          attachment_url: attachmentUrl,
        });
      } else {
        await employeeReportsApi.create({
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          project_id: projectId || null,
          attachment_url: attachmentUrl,
          is_anonymous: isAnonymous,
        });
      }

      setShowComposeModal(false);
      await loadReports();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save report.');
    } finally {
      setSubmitting(false);
    }
  };

  const openReviewModal = (item: EmployeeReportItem) => {
    setReviewTarget(item);
    setReviewStatus(item.status === 'OPEN' ? 'RESOLVED' : item.status);
    setBuilderReply(item.builder_reply || '');
  };

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSavingReview(true);
    try {
      await employeeReportsApi.update(reviewTarget.id, {
        status: reviewStatus,
        builder_reply: builderReply.trim() || null,
      });
      setReviewTarget(null);
      await loadReports();
    } catch (err: any) {
      alert(err?.message || 'Failed to update report');
    } finally {
      setSavingReview(false);
    }
  };

  const handleDeleteReport = async (item: EmployeeReportItem) => {
    if (!confirm(`Delete report "${item.title}"?`)) return;
    try {
      await employeeReportsApi.remove(item.id);
      await loadReports();
    } catch (err: any) {
      alert(err?.message || 'Failed to delete report');
    }
  };

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        (r.reporter?.name || '').toLowerCase().includes(q) ||
        (r.project?.name || '').toLowerCase().includes(q)
    );
  }, [reports, searchQuery]);

  const counts = useMemo(
    () => ({
      open: reports.filter((r) => r.status === 'OPEN').length,
      inReview: reports.filter((r) => r.status === 'IN_REVIEW').length,
      urgent: reports.filter((r) => r.priority === 'URGENT' && r.status !== 'RESOLVED' && r.status !== 'DISMISSED').length,
      resolved: reports.filter((r) => r.status === 'RESOLVED').length,
    }),
    [reports]
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-5 animate-in fade-in duration-300 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-border rounded-2xl p-5 shadow-2xs">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
            {isBuilder ? 'Employee Reports Inbox' : 'Report to Builder'}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {isBuilder
              ? 'Issues, mistake correction requests, and feedback sent by your team.'
              : 'Directly report any issue, mistake to fix, material problem, or suggestion to the Builder.'}
          </p>
        </div>

        <button
          type="button"
          onClick={openNewReport}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white shadow-sm hover:opacity-95 transition-opacity shrink-0 cursor-pointer"
          style={{ backgroundColor: '#2648E7' }}
        >
          <MessageSquarePlus size={16} />
          <span>{isBuilder ? 'New Note / Report' : 'Send Report'}</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white border border-border rounded-xl p-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Open</span>
          <p className="text-xl font-extrabold text-foreground mt-0.5">{counts.open}</p>
        </div>
        <div className="bg-white border border-border rounded-xl p-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">In Review</span>
          <p className="text-xl font-extrabold text-foreground mt-0.5">{counts.inReview}</p>
        </div>
        <div className="bg-white border border-border rounded-xl p-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Urgent Active</span>
          <p className="text-xl font-extrabold text-rose-600 mt-0.5">{counts.urgent}</p>
        </div>
        <div className="bg-white border border-border rounded-xl p-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Resolved</span>
          <p className="text-xl font-extrabold text-emerald-700 mt-0.5">{counts.resolved}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder={isBuilder ? 'Search by title, message, employee, or project...' : 'Search my reports...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-white border border-border rounded-xl text-xs font-medium focus:outline-none focus:border-[#2648E7]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-3 py-2 bg-white border border-border rounded-xl text-xs font-bold text-foreground"
        >
          <option value="ALL">All Status</option>
          <option value="OPEN">Open</option>
          <option value="IN_REVIEW">In Review</option>
          <option value="RESOLVED">Resolved</option>
          <option value="DISMISSED">Closed</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as any)}
          className="px-3 py-2 bg-white border border-border rounded-xl text-xs font-bold text-foreground"
        >
          <option value="ALL">All Categories</option>
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Reports List */}
      {loading ? (
        <div className="py-12 flex justify-center">
          <div className="w-7 h-7 rounded-full border-3 border-[#2648E7] border-t-transparent animate-spin" />
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="bg-white border border-border rounded-2xl p-10 text-center space-y-2">
          <MessageSquare size={32} className="mx-auto text-muted-foreground opacity-40" />
          <p className="font-bold text-sm text-foreground">No reports found</p>
          <p className="text-xs text-muted-foreground">
            {isBuilder
              ? 'Team submissions will appear here automatically.'
              : 'Click "Send Report" above to report anything directly to the Builder.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReports.map((item) => {
            const st = STATUS_STYLES[item.status] || STATUS_STYLES.OPEN;
            const pr = PRIORITY_STYLES[item.priority] || PRIORITY_STYLES.NORMAL;
            const catLabel = CATEGORY_OPTIONS.find((c) => c.id === item.category)?.label || item.category;
            const canEditItem = isBuilder || (item.reporter_id === user?.id && item.status === 'OPEN');

            return (
              <div key={item.id} className="bg-white border border-border rounded-2xl p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}>
                        {st.label}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${pr.cls}`}>
                        {pr.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                        {catLabel}
                      </span>
                      {item.project?.name && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700">
                          {item.project.name}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-foreground">{item.title}</h3>
                  </div>

                  <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                    {new Date(item.created_at).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {item.description}
                </p>

                {item.builder_reply && (
                  <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 text-xs space-y-1">
                    <p className="font-bold text-[#2648E7] text-[11px] uppercase tracking-wider">
                      Builder Response {item.reviewer?.name ? `· ${item.reviewer.name}` : ''}
                    </p>
                    <p className="text-slate-800 whitespace-pre-wrap">{item.builder_reply}</p>
                  </div>
                )}

                <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {item.is_anonymous && isBuilder && item.reporter_id !== user?.id
                        ? 'Anonymous Employee'
                        : item.reporter?.name || 'Team Member'}
                    </span>
                    <span>({formatRoleLabel(item.reporter_role)})</span>
                    {item.attachment_url && (
                      <a
                        href={item.attachment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#2648E7] font-bold hover:underline ml-2"
                      >
                        <Paperclip size={12} /> View Attachment <ExternalLink size={11} />
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isBuilder && (
                      <button
                        type="button"
                        onClick={() => openReviewModal(item)}
                        className="px-3 py-1.5 rounded-lg bg-[#2648E7] text-white text-xs font-bold hover:opacity-95 cursor-pointer"
                      >
                        Reply / Update Status
                      </button>
                    )}
                    {canEditItem && (
                      <button
                        type="button"
                        onClick={() => openEditReport(item)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#2648E7] hover:bg-blue-50 cursor-pointer"
                        title="Edit Report"
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                    {canEditItem && (
                      <button
                        type="button"
                        onClick={() => handleDeleteReport(item)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Delete Report"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Compose / Edit Report Modal */}
      {showComposeModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-border shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-slate-50">
              <h2 className="font-bold text-base text-foreground">
                {editingReport ? 'Edit Report' : 'Report to Builder'}
              </h2>
              <button
                type="button"
                onClick={() => setShowComposeModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleComposeSubmit} className="p-5 space-y-3.5 overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as EmployeeReportCategory)}
                    className="w-full px-3 py-2 bg-white border border-border rounded-xl text-xs font-semibold"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as EmployeeReportPriority)}
                    className="w-full px-3 py-2 bg-white border border-border rounded-xl text-xs font-semibold"
                  >
                    <option value="LOW">Low</option>
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
              </div>

              {projects.length > 0 && (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Related Project (Optional)
                  </label>
                  <select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-border rounded-xl text-xs font-semibold"
                  >
                    <option value="">General / All Projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short summary of issue, mistake, or update..."
                  className="w-full px-3 py-2.5 bg-white border border-border rounded-xl text-sm font-semibold focus:outline-none focus:border-[#2648E7]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Details *
                </label>
                <textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe clearly what happened, what needs correction, or what support is required..."
                  className="w-full px-3 py-2.5 bg-white border border-border rounded-xl text-sm focus:outline-none focus:border-[#2648E7]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Photo / Proof (Optional)
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-[#2648E7]"
                />
              </div>

              {!editingReport && !isBuilder && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={isAnonymous}
                    onChange={(e) => setIsAnonymous(e.target.checked)}
                    className="accent-[#2648E7]"
                  />
                  <EyeOff size={14} className="text-slate-500" />
                  <span>Hide my name (submit anonymously to Builder)</span>
                </label>
              )}

              <div className="pt-2 border-t border-border flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowComposeModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-muted-foreground hover:bg-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-[#2648E7] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Send size={13} />
                  <span>{submitting ? 'Sending...' : editingReport ? 'Save Changes' : 'Submit Report'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Builder Reply & Status Update Modal */}
      {reviewTarget && isBuilder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-border shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-slate-50">
              <div>
                <h2 className="font-bold text-base text-foreground">Review Report</h2>
                <p className="text-[11px] text-muted-foreground truncate max-w-xs">{reviewTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleReviewSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Status
                </label>
                <select
                  value={reviewStatus}
                  onChange={(e) => setReviewStatus(e.target.value as EmployeeReportStatus)}
                  className="w-full px-3 py-2 bg-white border border-border rounded-xl text-xs font-bold"
                >
                  <option value="OPEN">Open</option>
                  <option value="IN_REVIEW">In Review</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="DISMISSED">Closed / Dismissed</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Response to Employee (Optional)
                </label>
                <textarea
                  rows={4}
                  value={builderReply}
                  onChange={(e) => setBuilderReply(e.target.value)}
                  placeholder="Write an update or action taken..."
                  className="w-full px-3 py-2.5 bg-white border border-border rounded-xl text-sm focus:outline-none focus:border-[#2648E7]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-muted-foreground hover:bg-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReview}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-[#2648E7] disabled:opacity-50 cursor-pointer"
                >
                  {savingReview ? 'Saving...' : 'Save Response'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
