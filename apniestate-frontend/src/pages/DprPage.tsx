import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Clock,
  User,
  X,
  Layers,
  Camera,
  FileBarChart,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
  Search,
  Calendar,
  Package,
  Users,
  Pencil,
  Trash2,
} from 'lucide-react';
import { dprApi, type DPR, type CombinedDprReport } from '@/api/dpr';
import { apiClient } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { isAdminRole } from '@/utils/rbac';
import { useProject } from '@/context/ProjectContext';
import SmartDprModal from '@/components/dpr/SmartDprModal';
import { Card, Badge, Button } from '@/components/shared/FigmaComponents';
import AttachmentUploader from '@/components/shared/AttachmentUploader';

interface LightboxPhoto {
  url: string;
  name?: string;
  meta?: string;
}

interface LabourEvidenceItem {
  id: string;
  kind: string;
  result: string;
  captured_at: string;
  distance_m: number | null;
}

function formatShortDate(raw?: string | null) {
  if (!raw) return '—';
  return new Date(raw).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default function DprPage({ embedded = false }: { embedded?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { projects, activeProject, activeProjectId, loading: projectLoading } = useProject();

  const initialTab = searchParams.get('tab') === 'report' || searchParams.get('dprView') === 'report' ? 'report' : 'list';
  const [activeTab, setActiveTab] = useState<'list' | 'report'>(initialTab);

  const isAdmin = isAdminRole(user);
  const isReviewer = ['BUILDER', 'ADMIN', 'PROJECT_MANAGER'].includes(user?.role || '');

  // Strictly scope sites to the currently selected project from the topbar
  const allSites = useMemo(() => {
    if (!activeProjectId) return [];
    const proj = activeProject || projects.find((p) => p.id === activeProjectId);
    if (!proj || !Array.isArray(proj.sites)) return [];
    return proj.sites.map((s) => ({
      id: s.id,
      name: s.name,
      project_id: proj.id,
      projectName: proj.name,
    }));
  }, [activeProject, activeProjectId, projects]);

  // Filters for Day-by-Day DPRs
  const [dprs, setDprs] = useState<DPR[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterSiteId, setFilterSiteId] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [exactDate, setExactDate] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Site group attendance photos (Morning/Evening) when viewing a site + date
  const [groupPhotos, setGroupPhotos] = useState<Array<LabourEvidenceItem & { blobUrl?: string }>>([]);
  const [loadingGroupPhotos, setLoadingGroupPhotos] = useState(false);

  // Modals & Lightbox
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedDpr, setSelectedDpr] = useState<DPR | null>(null);
  const [editingDpr, setEditingDpr] = useState<DPR | null>(null);
  const [editDprForm, setEditDprForm] = useState<{
    date: string;
    summary: string;
    tomorrow_plan: string;
    completion_percentage: string;
    work_completed_area: string;
    weather: string;
    status: 'DRAFT' | 'SUBMITTED' | 'APPROVED';
  }>({
    date: '',
    summary: '',
    tomorrow_plan: '',
    completion_percentage: '',
    work_completed_area: '',
    weather: '',
    status: 'SUBMITTED',
  });
  const [savingDprEdit, setSavingDprEdit] = useState(false);
  const [deletingDprId, setDeletingDprId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ photos: LightboxPhoto[]; index: number } | null>(null);

  // Combined Report State
  const [repSiteId, setRepSiteId] = useState('');
  const [repFromDate, setRepFromDate] = useState('');
  const [repToDate, setRepToDate] = useState(todayIso);
  const [repStatus, setRepStatus] = useState('');
  const [incSections, setIncSections] = useState({
    work: true,
    materials: true,
    manpower: true,
    milestones: true,
    photos: true,
  });
  const [combinedReport, setCombinedReport] = useState<CombinedDprReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  useEffect(() => {
    if (searchParams.get('tab') === 'report' || searchParams.get('dprView') === 'report') setActiveTab('report');
    if (searchParams.get('action') === 'create') {
      setShowCreateModal(true);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Reset site selections and cached report whenever active topbar project changes
  useEffect(() => {
    setFilterSiteId('');
    setRepSiteId('');
    setCombinedReport(null);
  }, [activeProjectId]);

  const loadDprs = useCallback(async () => {
    if (!activeProjectId) {
      setDprs([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await dprApi.getAll({
        project_id: activeProjectId,
        site_id: filterSiteId || undefined,
        date: exactDate || undefined,
        start_date: !exactDate ? fromDate || undefined : undefined,
        end_date: !exactDate ? toDate || undefined : undefined,
        status: filterStatus || undefined,
      });
      if (res.data) setDprs(res.data);
    } catch (err) {
      console.error('Failed to load DPRs', err);
    } finally {
      setLoading(false);
    }
  }, [activeProjectId, filterSiteId, exactDate, fromDate, toDate, filterStatus]);

  useEffect(() => {
    if (activeTab === 'list') {
      void loadDprs();
    }
  }, [activeTab, loadDprs]);

  // Load site attendance group photos whenever a single site & date are chosen
  useEffect(() => {
    const targetSite = filterSiteId;
    const targetDate = exactDate;
    if (!targetSite || !targetDate || !['ADMIN', 'BUILDER', 'SITE_SUPERVISOR'].includes(user?.role || '')) {
      setGroupPhotos([]);
      return;
    }
    let cancelled = false;
    const createdUrls: string[] = [];
    setLoadingGroupPhotos(true);
    apiClient
      .get<{ items: LabourEvidenceItem[] }>(`/labour-logs/evidence?site_id=${encodeURIComponent(targetSite)}&date=${encodeURIComponent(targetDate)}`)
      .then(async (res) => {
        if (cancelled) return;
        const items = res.data?.items || [];
        const loaded = await Promise.all(
          items.map(async (item) => {
            try {
              const blob = await apiClient.privateImage(`/labour-logs/evidence/${item.id}`);
              const blobUrl = URL.createObjectURL(blob);
              createdUrls.push(blobUrl);
              return { ...item, blobUrl };
            } catch {
              return item;
            }
          })
        );
        if (!cancelled) setGroupPhotos(loaded);
      })
      .catch(() => {
        if (!cancelled) setGroupPhotos([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingGroupPhotos(false);
      });

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [filterSiteId, exactDate, user?.role]);

  const loadCombinedReport = useCallback(async () => {
    if (!activeProjectId) return;
    setReportLoading(true);
    try {
      const res = await dprApi.getCombinedReport({
        project_id: activeProjectId,
        site_id: repSiteId || undefined,
        start_date: repFromDate || undefined,
        end_date: repToDate || todayIso(),
        status: repStatus || undefined,
      });
      if (res.data) setCombinedReport(res.data);
    } catch (err) {
      console.error('Failed to generate combined DPR report', err);
    } finally {
      setReportLoading(false);
    }
  }, [activeProjectId, repSiteId, repFromDate, repToDate, repStatus]);

  useEffect(() => {
    if (activeTab === 'report' && !combinedReport && !reportLoading) {
      void loadCombinedReport();
    }
  }, [activeTab, combinedReport, reportLoading, loadCombinedReport]);

  const handleStatusChange = async (dpr: DPR, newStatus: 'SUBMITTED' | 'APPROVED', e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const res = await dprApi.update(dpr.id, { status: newStatus });
      if (res.data && selectedDpr?.id === dpr.id) {
        setSelectedDpr({ ...selectedDpr, ...res.data });
      }
      await loadDprs();
    } catch (error: any) {
      alert(error.message || 'Failed to update DPR status');
    }
  };

  const openAdminEditDpr = (dpr: DPR) => {
    setEditingDpr(dpr);
    setEditDprForm({
      date: dpr.report_date ? new Date(dpr.report_date).toISOString().slice(0, 10) : '',
      summary: dpr.summary || dpr.work_completed || '',
      tomorrow_plan: dpr.tomorrow_plan || '',
      completion_percentage:
        dpr.completion_percentage !== null && dpr.completion_percentage !== undefined
          ? String(dpr.completion_percentage)
          : '',
      work_completed_area:
        dpr.work_completed_area !== null && dpr.work_completed_area !== undefined
          ? String(dpr.work_completed_area)
          : '',
      weather: dpr.weather || '',
      status: dpr.status || 'SUBMITTED',
    });
  };

  const handleSaveAdminDpr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDpr || !editDprForm.summary.trim()) return;
    setSavingDprEdit(true);
    try {
      const res = await dprApi.update(editingDpr.id, {
        date: editDprForm.date || undefined,
        summary: editDprForm.summary.trim(),
        tomorrow_plan: editDprForm.tomorrow_plan.trim() || null,
        completion_percentage:
          editDprForm.completion_percentage !== '' ? Number(editDprForm.completion_percentage) : null,
        work_completed_area:
          editDprForm.work_completed_area !== '' ? Number(editDprForm.work_completed_area) : null,
        weather: editDprForm.weather.trim() || null,
        status: editDprForm.status,
      });
      if (res.data && selectedDpr?.id === editingDpr.id) {
        setSelectedDpr({ ...selectedDpr, ...res.data });
      }
      setEditingDpr(null);
      await loadDprs();
    } catch (error: any) {
      alert(error.message || 'Failed to save DPR changes');
    } finally {
      setSavingDprEdit(false);
    }
  };

  const handleDeleteDpr = async (dpr: DPR) => {
    if (!isAdmin) return;
    if (!window.confirm(`Delete DPR from ${formatShortDate(dpr.report_date)}?`)) return;
    setDeletingDprId(dpr.id);
    try {
      await dprApi.delete(dpr.id);
      if (selectedDpr?.id === dpr.id) setSelectedDpr(null);
      await loadDprs();
    } catch (error: any) {
      alert(error.message || 'Failed to delete DPR');
    } finally {
      setDeletingDprId(null);
    }
  };

  const applyQuickDate = (preset: 'ALL' | 'TODAY' | 'WEEK' | 'MONTH') => {
    const today = todayIso();
    if (preset === 'ALL') {
      setExactDate('');
      setFromDate('');
      setToDate('');
    } else if (preset === 'TODAY') {
      setExactDate(today);
      setFromDate('');
      setToDate('');
    } else if (preset === 'WEEK') {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      setExactDate('');
      setFromDate(d.toISOString().slice(0, 10));
      setToDate(today);
    } else if (preset === 'MONTH') {
      const d = new Date();
      const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10);
      setExactDate('');
      setFromDate(first);
      setToDate(today);
    }
  };

  const filteredDprs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dprs;
    return dprs.filter((d) =>
      [
        d.summary,
        d.work_completed,
        d.work_in_progress,
        d.site?.name,
        d.site?.project?.name,
        d.submitter?.name,
        d.milestone?.name,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [dprs, search]);

  const exportCombinedPdf = async () => {
    if (!combinedReport) return;
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const projName = activeProject?.name || 'Project';

    doc.setFontSize(16);
    doc.text('Combined Daily Progress Report', 14, 16);
    doc.setFontSize(10);
    doc.setTextColor(90);
    doc.text(
      `Project: ${projName}   |   Period: ${formatShortDate(combinedReport.range.start_date)} – ${formatShortDate(combinedReport.range.end_date)}`,
      14,
      23
    );
    doc.text(
      `Reports: ${combinedReport.totals.total_reports} (Approved: ${combinedReport.totals.approved_reports})   |   Workers Logged: ${combinedReport.totals.total_present}   |   Photos: ${combinedReport.totals.total_photos}`,
      14,
      29
    );

    let y = 35;

    if (incSections.milestones && combinedReport.milestones_summary.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Milestone', 'Scope Done', 'Reported in Period', 'Progress']],
        body: combinedReport.milestones_summary.map((m) => [
          m.name,
          `${m.completed_area} / ${m.total_area || '—'} ${m.area_unit}`,
          `+${m.reported_area_in_range} ${m.area_unit}`,
          `${m.progress_percentage}%`,
        ]),
        styles: { fontSize: 9 },
        headStyles: { fillColor: [38, 72, 231] },
      });
      y = (doc as any).lastAutoTable.finalY + 6;
    }

    if (incSections.materials && combinedReport.materials_consumed.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Material', 'Total Quantity Consumed', 'Unit']],
        body: combinedReport.materials_consumed.map((m) => [m.name, String(m.total_quantity), m.unit]),
        styles: { fontSize: 9 },
        headStyles: { fillColor: [15, 23, 42] },
      });
      y = (doc as any).lastAutoTable.finalY + 6;
    }

    if (incSections.work && combinedReport.entries.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Date', 'Site', 'By', 'Status', 'Work Summary']],
        body: combinedReport.entries.map((e) => [
          formatShortDate(e.report_date),
          e.site_name,
          e.submitter_name,
          e.status,
          e.summary || e.work_completed || '—',
        ]),
        styles: { fontSize: 8.5, cellWidth: 'wrap' },
        columnStyles: { 4: { cellWidth: 75 } },
        headStyles: { fillColor: [38, 72, 231] },
      });
    }

    doc.save(`DPR_Combined_${combinedReport.range.start_date}_to_${combinedReport.range.end_date}.pdf`);
  };

  if (!projectLoading && (!activeProjectId || !activeProject)) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 text-center">
        <p className="text-base font-bold text-slate-800">Select a Project</p>
        <p className="text-xs text-slate-500 mt-1">
          Choose a project from the top bar to view and manage Daily Progress Reports.
        </p>
      </div>
    );
  }

  return (
    <div className={embedded ? 'space-y-4 pb-12' : 'max-w-5xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-5'}>
      {/* Compact Header + Tab Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          {!embedded && <h1 className="text-xl font-bold text-slate-900">Daily Progress Reports</h1>}
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daily DPRs & Photos
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('report')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                activeTab === 'report' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileBarChart size={14} /> Combined Report
            </button>
          </div>
        </div>

        <Button
          onClick={() => setShowCreateModal(true)}
          disabled={projectLoading}
          variant={isReviewer ? 'secondary' : 'primary'}
          icon={<Plus size={15} />}
        >
          {isReviewer ? 'Add DPR' : 'Submit DPR'}
        </Button>
      </div>

      {activeTab === 'list' ? (
        <>
          {/* Fast Filter Bar */}
          <Card className="p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative lg:col-span-2">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search work summary, site, milestone..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <select
                value={filterSiteId}
                onChange={(e) => setFilterSiteId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-700"
              >
                <option value="">All Sites</option>
                {allSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-700"
              >
                <option value="">All Status</option>
                <option value="SUBMITTED">Submitted (Pending Review)</option>
                <option value="APPROVED">Approved</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>

            {/* Date-wise Controls */}
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 text-xs">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => applyQuickDate('ALL')}
                  className={`px-2.5 py-1 rounded-lg font-medium ${
                    !exactDate && !fromDate && !toDate ? 'bg-[#2648E7] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  All Dates
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickDate('TODAY')}
                  className={`px-2.5 py-1 rounded-lg font-medium ${
                    exactDate === todayIso() ? 'bg-[#2648E7] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickDate('WEEK')}
                  className="px-2.5 py-1 rounded-lg font-medium bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  Last 7 Days
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickDate('MONTH')}
                  className="px-2.5 py-1 rounded-lg font-medium bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  This Month
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <label className="inline-flex items-center gap-1 text-slate-600">
                  <Calendar size={13} /> Day:
                  <input
                    type="date"
                    value={exactDate}
                    onChange={(e) => {
                      setExactDate(e.target.value);
                      if (e.target.value) {
                        setFromDate('');
                        setToDate('');
                      }
                    }}
                    className="px-2 py-1 border border-slate-200 rounded-lg bg-white text-slate-800"
                  />
                </label>
                <label className="inline-flex items-center gap-1 text-slate-600">
                  From:
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setExactDate('');
                      setFromDate(e.target.value);
                    }}
                    className="px-2 py-1 border border-slate-200 rounded-lg bg-white text-slate-800"
                  />
                </label>
                <label className="inline-flex items-center gap-1 text-slate-600">
                  To:
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setExactDate('');
                      setToDate(e.target.value);
                    }}
                    className="px-2 py-1 border border-slate-200 rounded-lg bg-white text-slate-800"
                  />
                </label>
              </div>
            </div>
          </Card>

          {/* Site Attendance Group Photos (shown when filtering a specific Site + Day) */}
          {(loadingGroupPhotos || groupPhotos.length > 0) && (
            <Card className="p-4">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Camera size={15} className="text-blue-600" /> Site Attendance Group Photos ({formatShortDate(exactDate)})
                </h2>
                {loadingGroupPhotos && <span className="text-xs text-slate-400">Loading...</span>}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {groupPhotos.map((item) => {
                  const onSite = item.result === 'ON_SITE';
                  return (
                    <div key={item.id} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                      {item.blobUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              photos: groupPhotos
                                .filter((g) => g.blobUrl)
                                .map((g) => ({
                                  url: g.blobUrl!,
                                  name: `${g.kind} Photo`,
                                  meta: `${new Date(g.captured_at).toLocaleString()} · ${g.result.replace(/_/g, ' ')}`,
                                })),
                              index: groupPhotos.filter((g) => g.blobUrl).findIndex((g) => g.id === item.id),
                            })
                          }
                          className="relative w-full h-28 block cursor-pointer group"
                        >
                          <img
                            src={item.blobUrl}
                            alt={item.kind}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:opacity-90"
                          />
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-bold uppercase">
                            {item.kind}
                          </span>
                          <span
                            className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                              onSite
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {onSite ? 'On Site' : item.result.replace(/_/g, ' ')}
                          </span>
                        </button>
                      ) : (
                        <div className="w-full h-28 bg-slate-200 flex items-center justify-center text-xs text-slate-500">
                          Photo unavailable
                        </div>
                      )}
                      <div className="px-2.5 py-1.5 bg-white border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-800">
                          {new Date(item.captured_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {item.distance_m != null && <span>{Math.round(item.distance_m)}m from site</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Day-wise DPR List */}
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : filteredDprs.length === 0 ? (
            <Card className="py-14 text-center text-slate-500">
              <p className="font-semibold text-slate-700">No DPRs match these filters</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredDprs.map((dpr) => {
                const photos = dpr.resolved_photos || [];
                return (
                  <Card
                    key={dpr.id}
                    className="p-4 hover:border-blue-200 transition-colors cursor-pointer"
                    onClick={() => setSelectedDpr(dpr)}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900">{dpr.site?.name || 'Site'}</span>
                          <span className="text-xs text-slate-500">{dpr.site?.project?.name}</span>
                          <Badge
                            variant={
                              dpr.status === 'APPROVED'
                                ? 'success'
                                : dpr.status === 'SUBMITTED'
                                ? 'info'
                                : 'secondary'
                            }
                          >
                            {dpr.status}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                            <Clock size={12} /> {formatShortDate(dpr.report_date)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <User size={12} /> {dpr.submitter?.name || 'Staff'}
                          </span>
                          {photos.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
                              <Camera size={12} /> {photos.length} Photo{photos.length > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        {isReviewer && dpr.status === 'SUBMITTED' && (
                          <Button
                            size="sm"
                            variant="success"
                            onClick={() => void handleStatusChange(dpr, 'APPROVED')}
                          >
                            Approve
                          </Button>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 line-clamp-2 mb-3">
                      {dpr.summary || dpr.work_completed}
                    </p>

                    {/* Inline Thumbnail Strip */}
                    {photos.length > 0 && (
                      <div className="flex items-center gap-2 overflow-x-auto pb-1 mb-2.5">
                        {photos.slice(0, 6).map((p, idx) => (
                          <img
                            key={p.id}
                            src={p.thumbnail_url || p.url}
                            alt={p.name || 'DPR Photo'}
                            loading="lazy"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLightbox({
                                photos: photos.map((ph) => ({
                                  url: ph.url,
                                  name: ph.name,
                                  meta: `${dpr.site?.name || 'Site'} · ${formatShortDate(dpr.report_date)}`,
                                })),
                                index: idx,
                              });
                            }}
                            className="w-16 h-16 shrink-0 object-cover rounded-xl border border-slate-200 hover:opacity-90"
                          />
                        ))}
                        {photos.length > 6 && (
                          <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-xs font-bold text-slate-700 shrink-0">
                            +{photos.length - 6}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {dpr.milestone && (
                        <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg font-semibold inline-flex items-center gap-1">
                          <Layers size={12} /> {dpr.milestone.name}
                          {dpr.work_completed_area != null && dpr.work_completed_area > 0 && (
                            <span className="ml-1 font-bold">
                              (+{dpr.work_completed_area} {dpr.milestone.area_unit || 'sq m'})
                            </span>
                          )}
                        </span>
                      )}
                      {dpr.completion_percentage != null && (
                        <span className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg font-semibold">
                          {dpr.completion_percentage}% Progress
                        </span>
                      )}
                      {Array.isArray(dpr.material_consumptions) && dpr.material_consumptions.length > 0 && (
                        <span className="px-2.5 py-1 bg-amber-50 text-amber-800 rounded-lg font-medium">
                          {dpr.material_consumptions.length} Materials
                        </span>
                      )}
                      {dpr.weather && (
                        <span className="px-2.5 py-1 bg-sky-50 text-sky-700 rounded-lg font-medium">
                          {dpr.weather}
                        </span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* COMBINED WORK REPORT TAB */
        <div className="space-y-4">
          <Card className="p-4 space-y-3 print:hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <select
                value={repSiteId}
                onChange={(e) => setRepSiteId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-700"
              >
                <option value="">All Sites</option>
                {allSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-1.5 text-xs text-slate-600 border border-slate-200 rounded-xl px-2.5 py-1.5 bg-white">
                <span>From:</span>
                <input
                  type="date"
                  value={repFromDate}
                  onChange={(e) => setRepFromDate(e.target.value)}
                  className="w-full text-slate-800 bg-transparent focus:outline-none"
                  title="Leave empty for cumulative Up-to-Date report"
                />
              </label>

              <label className="flex items-center gap-1.5 text-xs text-slate-600 border border-slate-200 rounded-xl px-2.5 py-1.5 bg-white">
                <span>Up to:</span>
                <input
                  type="date"
                  value={repToDate}
                  onChange={(e) => setRepToDate(e.target.value)}
                  className="w-full text-slate-800 bg-transparent focus:outline-none"
                />
              </label>

              <select
                value={repStatus}
                onChange={(e) => setRepStatus(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white text-slate-700"
              >
                <option value="">All Status</option>
                <option value="APPROVED">Approved Only</option>
                <option value="SUBMITTED">Submitted Only</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                {(
                  [
                    ['work', 'Work Log'],
                    ['milestones', 'Milestones'],
                    ['materials', 'Materials'],
                    ['manpower', 'Manpower'],
                    ['photos', 'Photos'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={incSections[key]}
                      onChange={(e) => setIncSections({ ...incSections, [key]: e.target.checked })}
                      className="accent-[#2648E7]"
                    />
                    {label}
                  </label>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <Button onClick={() => void loadCombinedReport()} variant="primary" size="sm">
                  {reportLoading ? 'Building...' : 'Generate Report'}
                </Button>
                {combinedReport && (
                  <>
                    <Button onClick={() => void exportCombinedPdf()} variant="secondary" size="sm" icon={<Download size={14} />}>
                      PDF
                    </Button>
                    <Button onClick={() => window.print()} variant="secondary" size="sm" icon={<Printer size={14} />}>
                      Print
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Card>

          {reportLoading ? (
            <div className="h-48 rounded-2xl bg-slate-100 animate-pulse" />
          ) : combinedReport ? (
            <Card className="p-5 space-y-5">
              <div className="border-b border-slate-100 pb-3 flex flex-wrap justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Combined Work Report · {activeProject?.name || 'Project'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatShortDate(combinedReport.range.start_date)} – {formatShortDate(combinedReport.range.end_date)}
                  </p>
                </div>
                <Badge variant="info">{combinedReport.totals.total_reports} DPRs</Badge>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[11px] font-semibold text-slate-500">Approved / Total</p>
                  <p className="text-lg font-bold text-slate-900">
                    {combinedReport.totals.approved_reports} / {combinedReport.totals.total_reports}
                  </p>
                </div>
                {incSections.manpower && (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-100">
                    <p className="text-[11px] font-semibold text-blue-700 flex items-center justify-center gap-1">
                      <Users size={12} /> Workers Logged
                    </p>
                    <p className="text-lg font-bold text-blue-900">
                      {combinedReport.totals.total_present} ({combinedReport.totals.total_overtime_hours}h OT)
                    </p>
                  </div>
                )}
                {incSections.materials && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-100">
                    <p className="text-[11px] font-semibold text-amber-800 flex items-center justify-center gap-1">
                      <Package size={12} /> Materials Used
                    </p>
                    <p className="text-lg font-bold text-amber-900">{combinedReport.materials_consumed.length} items</p>
                  </div>
                )}
                {incSections.photos && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                    <p className="text-[11px] font-semibold text-emerald-700 flex items-center justify-center gap-1">
                      <Camera size={12} /> Site Photos
                    </p>
                    <p className="text-lg font-bold text-emerald-900">{combinedReport.totals.total_photos}</p>
                  </div>
                )}
              </div>

              {incSections.milestones && combinedReport.milestones_summary.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Milestone Progress</h3>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="p-2.5">Milestone</th>
                          <th className="p-2.5">Overall Scope</th>
                          <th className="p-2.5">Period Done</th>
                          <th className="p-2.5">Progress</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {combinedReport.milestones_summary.map((m) => (
                          <tr key={m.id}>
                            <td className="p-2.5 font-semibold text-slate-900">{m.name}</td>
                            <td className="p-2.5 text-slate-600">
                              {m.completed_area} / {m.total_area || '—'} {m.area_unit}
                            </td>
                            <td className="p-2.5 font-semibold text-indigo-700">
                              +{m.reported_area_in_range} {m.area_unit}
                            </td>
                            <td className="p-2.5 font-bold text-slate-900">{m.progress_percentage}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {incSections.materials && combinedReport.materials_consumed.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Total Materials Consumed
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {combinedReport.materials_consumed.map((m) => (
                      <div
                        key={m.material_id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <span className="font-semibold text-slate-800">{m.name}</span>
                        <span className="font-bold text-slate-900">
                          {m.total_quantity} {m.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {incSections.work && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Combined Work Entries ({combinedReport.entries.length})
                  </h3>
                  {combinedReport.entries.length === 0 ? (
                    <p className="text-sm text-slate-500">No work reports in this date range.</p>
                  ) : (
                    <div className="space-y-2">
                      {combinedReport.entries.map((entry) => (
                        <div key={entry.id} className="p-3 rounded-xl border border-slate-200 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                            <span className="font-bold text-slate-900">
                              {formatShortDate(entry.report_date)} · {entry.site_name}
                            </span>
                            <span className="text-xs text-slate-500">
                              {entry.submitter_name} · {entry.status}
                            </span>
                          </div>
                          <p className="text-slate-700 text-xs whitespace-pre-wrap">
                            {entry.summary || entry.work_completed}
                          </p>
                          {entry.reasons_for_delay && (
                            <p className="text-xs text-rose-700 mt-1">Delay/Issue: {entry.reasons_for_delay}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {incSections.photos && combinedReport.photos.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Site Photographs ({combinedReport.photos.length})
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                    {combinedReport.photos.map((photo, idx) => (
                      <div
                        key={`${photo.id}-${idx}`}
                        onClick={() =>
                          setLightbox({
                            photos: combinedReport.photos.map((ph) => ({
                              url: ph.url,
                              name: ph.name,
                              meta: `${ph.site_name} · ${formatShortDate(ph.report_date)}`,
                            })),
                            index: idx,
                          })
                        }
                        className="cursor-pointer group"
                      >
                        <img
                          src={photo.thumbnail_url || photo.url}
                          alt={photo.name || 'Site photo'}
                          loading="lazy"
                          className="w-full h-28 object-cover rounded-xl border border-slate-200 group-hover:opacity-90"
                        />
                        <p className="text-[11px] text-slate-600 mt-1 truncate">
                          {formatShortDate(photo.report_date)} · {photo.site_name}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          ) : null}
        </div>
      )}

      {/* CREATE SMART DPR MODAL */}
      {showCreateModal && (
        <SmartDprModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          projectId={activeProjectId || undefined}
          sites={allSites}
          onSuccess={() => {
            setShowCreateModal(false);
            void loadDprs();
          }}
        />
      )}

      {/* DETAIL & PHOTO MODAL */}
      {selectedDpr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60">
          <Card className="w-full max-w-4xl h-[90vh] flex flex-col overflow-hidden bg-white rounded-2xl shadow-2xl border-0">
            <div className="p-4 border-b flex flex-wrap justify-between items-start sm:items-center gap-2 bg-slate-50">
              <div className="min-w-0">
                <h2 className="text-base font-bold flex flex-wrap items-center gap-2">
                  {selectedDpr.site?.name}
                  <Badge
                    variant={
                      selectedDpr.status === 'APPROVED'
                        ? 'success'
                        : selectedDpr.status === 'SUBMITTED'
                        ? 'info'
                        : 'secondary'
                    }
                  >
                    {selectedDpr.status}
                  </Badge>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatShortDate(selectedDpr.report_date)} · {selectedDpr.submitter?.name}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {selectedDpr.status === 'DRAFT' && (
                  <Button onClick={() => void handleStatusChange(selectedDpr, 'SUBMITTED')} variant="primary" size="sm">
                    Submit
                  </Button>
                )}
                {isReviewer && selectedDpr.status === 'SUBMITTED' && (
                  <Button onClick={() => void handleStatusChange(selectedDpr, 'APPROVED')} variant="success" size="sm">
                    Approve
                  </Button>
                )}
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => openAdminEditDpr(selectedDpr)}
                      title="Admin Edit DPR"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700"
                    >
                      <Pencil size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDpr(selectedDpr)}
                      disabled={deletingDprId === selectedDpr.id}
                      title="Admin Delete DPR"
                      className="inline-flex items-center justify-center p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 disabled:opacity-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedDpr(null)}
                  className="p-1.5 hover:bg-slate-200 rounded-full text-slate-500"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 flex flex-col md:flex-row gap-5">
              <div className="flex-1 space-y-5">
                {selectedDpr.milestone && (
                  <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-100 text-xs">
                    <div className="flex items-center justify-between font-bold text-indigo-900 mb-1">
                      <span className="inline-flex items-center gap-1.5">
                        <Layers size={14} /> {selectedDpr.milestone.name}
                      </span>
                      <span>{selectedDpr.completion_percentage ?? selectedDpr.milestone.progress_percentage}%</span>
                    </div>
                    <p className="text-indigo-800">
                      Reported: {selectedDpr.work_completed_area ?? 0} {selectedDpr.milestone.area_unit || 'sq m'} · Total:{' '}
                      {selectedDpr.milestone.completed_area || 0} / {selectedDpr.milestone.total_area || '—'}{' '}
                      {selectedDpr.milestone.area_unit || 'sq m'}
                    </p>
                  </div>
                )}

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b pb-1 mb-2">
                    Work Summary
                  </h4>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap">
                    {selectedDpr.summary || selectedDpr.work_completed}
                  </p>
                </div>

                {selectedDpr.tomorrow_plan && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b pb-1 mb-2">
                      Tomorrow’s Plan
                    </h4>
                    <p className="text-sm text-slate-800 whitespace-pre-wrap">{selectedDpr.tomorrow_plan}</p>
                  </div>
                )}

                {selectedDpr.material_consumptions && selectedDpr.material_consumptions.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b pb-1 mb-2">
                      Materials Consumed
                    </h4>
                    <ul className="text-sm space-y-1.5">
                      {selectedDpr.material_consumptions.map((m: any, i: number) => (
                        <li key={i} className="flex justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                          <span className="font-semibold text-slate-800">{m.material?.name || m.name}</span>
                          <span className="font-bold text-indigo-700">
                            {m.quantity} {m.unit || m.material?.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {selectedDpr.attendance_data && typeof selectedDpr.attendance_data === 'object' && (
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="p-2.5 bg-blue-50 rounded-xl">
                      <p className="text-blue-600 font-semibold">Present</p>
                      <p className="text-base font-bold text-blue-900">{selectedDpr.attendance_data.workersPresent || 0}</p>
                    </div>
                    <div className="p-2.5 bg-red-50 rounded-xl">
                      <p className="text-red-600 font-semibold">Absent</p>
                      <p className="text-base font-bold text-red-900">{selectedDpr.attendance_data.workersAbsent || 0}</p>
                    </div>
                    <div className="p-2.5 bg-purple-50 rounded-xl">
                      <p className="text-purple-600 font-semibold">Overtime</p>
                      <p className="text-base font-bold text-purple-900">
                        {selectedDpr.attendance_data.totalOvertime || 0} hrs
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="w-full md:w-80 bg-slate-50 p-4 rounded-2xl space-y-4 border border-slate-100">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b pb-1">
                  Photographs & Media
                </h4>

                {selectedDpr.resolved_photos && selectedDpr.resolved_photos.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {selectedDpr.resolved_photos.map((p, idx) => (
                      <img
                        key={p.id}
                        src={p.thumbnail_url || p.url}
                        alt={p.name || 'DPR Photo'}
                        onClick={() =>
                          setLightbox({
                            photos: selectedDpr.resolved_photos!.map((ph) => ({
                              url: ph.url,
                              name: ph.name,
                              meta: `${selectedDpr.site?.name || 'Site'} · ${formatShortDate(selectedDpr.report_date)}`,
                            })),
                            index: idx,
                          })
                        }
                        className="w-full h-24 object-cover rounded-xl border border-slate-200 cursor-pointer hover:opacity-90"
                      />
                    ))}
                  </div>
                )}

                <AttachmentUploader
                  entityType="DPR"
                  entityId={selectedDpr.id}
                  category="Progress Photo"
                  readOnly={selectedDpr.status === 'APPROVED' && !isAdmin}
                  onChanged={() => {
                    void loadDprs();
                    void dprApi
                      .getById(selectedDpr.id)
                      .then((fresh) => {
                        if (fresh.data) setSelectedDpr(fresh.data);
                      })
                      .catch(() => {});
                  }}
                />
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ADMIN EDIT DPR MODAL */}
      {editingDpr && isAdmin && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <Card className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border-0 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Edit DPR Record</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {editingDpr.site?.name || 'Site'} · Correct entry mistakes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDpr(null)}
                className="p-1.5 hover:bg-slate-200 rounded-full text-slate-500"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveAdminDpr} className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Report Date</label>
                  <input
                    type="date"
                    value={editDprForm.date}
                    onChange={(e) => setEditDprForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                  <select
                    value={editDprForm.status}
                    onChange={(e) =>
                      setEditDprForm((p) => ({
                        ...p,
                        status: e.target.value as 'DRAFT' | 'SUBMITTED' | 'APPROVED',
                      }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  >
                    <option value="DRAFT">DRAFT</option>
                    <option value="SUBMITTED">SUBMITTED</option>
                    <option value="APPROVED">APPROVED</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Work Summary *</label>
                <textarea
                  rows={3}
                  required
                  value={editDprForm.summary}
                  onChange={(e) => setEditDprForm((p) => ({ ...p, summary: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Tomorrow’s Plan</label>
                <textarea
                  rows={2}
                  value={editDprForm.tomorrow_plan}
                  onChange={(e) => setEditDprForm((p) => ({ ...p, tomorrow_plan: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Progress (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={editDprForm.completion_percentage}
                    onChange={(e) =>
                      setEditDprForm((p) => ({ ...p, completion_percentage: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Area Completed</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={editDprForm.work_completed_area}
                    onChange={(e) =>
                      setEditDprForm((p) => ({ ...p, work_completed_area: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Weather</label>
                  <input
                    type="text"
                    value={editDprForm.weather}
                    onChange={(e) => setEditDprForm((p) => ({ ...p, weather: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingDpr(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDprEdit}
                  className="px-4 py-2 rounded-xl bg-[#2648E7] hover:bg-[#1e3ac7] text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingDprEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* PHOTO LIGHTBOX */}
      {lightbox && lightbox.photos[lightbox.index] && (
        <div
          className="fixed inset-0 z-[1200] bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div className="w-full max-w-4xl flex items-center justify-between text-white text-xs mb-3" onClick={(e) => e.stopPropagation()}>
            <div>
              <p className="font-semibold text-sm">{lightbox.photos[lightbox.index].name || 'Site Photo'}</p>
              {lightbox.photos[lightbox.index].meta && (
                <p className="text-slate-300">{lightbox.photos[lightbox.index].meta}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <a
                href={lightbox.photos[lightbox.index].url}
                download
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              >
                Open / Save
              </a>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="relative flex items-center justify-center w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            {lightbox.photos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightbox({
                    ...lightbox,
                    index: (lightbox.index - 1 + lightbox.photos.length) % lightbox.photos.length,
                  })
                }
                className="absolute left-2 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <ChevronLeft size={22} />
              </button>
            )}
            <img
              src={lightbox.photos[lightbox.index].url}
              alt="Enlarged site photo"
              className="max-h-[78vh] max-w-full rounded-xl object-contain"
            />
            {lightbox.photos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightbox({
                    ...lightbox,
                    index: (lightbox.index + 1) % lightbox.photos.length,
                  })
                }
                className="absolute right-2 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <ChevronRight size={22} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
