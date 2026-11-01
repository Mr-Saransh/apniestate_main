import React, { useState, useEffect } from 'react';
import {
  Plus,
  Clock,
  CheckCircle,
  AlertCircle,
  User,
  X,
  Layers,
} from 'lucide-react';
import { dprApi, type DPR } from '@/api/dpr';
import { apiClient } from '@/api/client';
import SmartDprModal from '@/components/dpr/SmartDprModal';
import { PH, Card, Badge, SrchBar, Button } from '@/components/shared/FigmaComponents';
import AttachmentUploader from '@/components/shared/AttachmentUploader';
import DateRangeFilter from '@/components/shared/DateRangeFilter';
import { isWithinDateRange } from '@/utils/dateFilter';

interface Project {
  id: string;
  name: string;
}

interface Site {
  id: string;
  name: string;
  project_id: string;
}

export default function DprPage() {
  const [dprs, setDprs] = useState<DPR[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterProjectId, setFilterProjectId] = useState('');
  const [filterSiteId, setFilterSiteId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedDpr, setSelectedDpr] = useState<DPR | null>(null);

  // Load Initial Data
  const loadData = async () => {
    try {
      const [projectsRes, sitesRes, dprsRes] = await Promise.all([
        apiClient.get<Project[]>('/projects'),
        apiClient.get<Site[]>('/sites'),
        dprApi.getAll({ project_id: filterProjectId, site_id: filterSiteId }),
      ]);
      if (projectsRes.data) setProjects(projectsRes.data);
      if (sitesRes.data) setSites(sitesRes.data);
      if (dprsRes.data) setDprs(dprsRes.data);
    } catch (err) {
      console.error('Failed to load DPR page data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filterProjectId, filterSiteId]);

  // Status Change for existing DPR
  const handleStatusChange = async (dpr: DPR, newStatus: 'SUBMITTED' | 'APPROVED') => {
    try {
      const res = await dprApi.update(dpr.id, { status: newStatus });
      loadData();
      if (res.data && selectedDpr?.id === dpr.id) {
        setSelectedDpr(res.data);
      }
    } catch (error: any) {
      alert(error.message || 'Failed to update status');
    }
  };

  const filteredDprs = dprs.filter((d) => {
    const matchesSearch =
      d.summary?.toLowerCase().includes(search.toLowerCase()) ||
      d.work_completed?.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    return isWithinDateRange(d.report_date || d.created_at, fromDate, toDate);
  });

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PH title="Daily Progress Reports" sub="Report once, review, approve, and track real milestone progress" />
        <div className="flex items-center gap-2">
          <Button
            onClick={() => setShowCreateModal(true)}
            icon={<Plus size={16} />}
          >
            Create Daily Report
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <Card className="p-4 flex flex-col sm:flex-row gap-4">
        <div className="flex-1">
          <SrchBar placeholder="Search DPRs by summary or work completed..." onChange={(e: any) => setSearch(e.target.value)} />
        </div>
        <select
          className="px-3 py-2 border rounded-lg text-sm bg-white text-gray-700"
          value={filterProjectId}
          onChange={(e) => setFilterProjectId(e.target.value)}
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          className="px-3 py-2 border rounded-lg text-sm bg-white text-gray-700"
          value={filterSiteId}
          onChange={(e) => setFilterSiteId(e.target.value)}
        >
          <option value="">All Sites</option>
          {sites
            .filter((s) => !filterProjectId || s.project_id === filterProjectId)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
      </Card>

      {/* Date Range Filter for DPRs */}
      <DateRangeFilter
        fromDate={fromDate}
        toDate={toDate}
        onChange={(from, to) => {
          setFromDate(from);
          setToDate(to);
        }}
        label="Filter Daily Progress Reports by Date"
      />

      {/* Timeline View */}
      <div className="space-y-6">
        {filteredDprs.length === 0 ? (
          <div className="text-center py-16 text-gray-500 bg-white rounded-2xl border border-gray-100 shadow-sm">
            <Plus size={32} className="mx-auto text-primary/40 mb-3" />
            <h3 className="font-semibold text-gray-800 text-base">No Daily Progress Reports found</h3>
            <p className="text-xs text-gray-400 mt-1 max-w-sm mx-auto">
              Click &quot;Create Daily Report&quot; to log today’s work progress and material consumptions.
            </p>
          </div>
        ) : (
          <div className="relative border-l-2 border-gray-100 ml-4 pl-6 space-y-6">
            {filteredDprs.map((dpr) => (
              <div key={dpr.id} className="relative">
                <div
                  className={`absolute -left-[35px] w-6 h-6 rounded-full flex items-center justify-center border-4 border-white ${
                    dpr.status === 'APPROVED'
                      ? 'bg-green-500'
                      : dpr.status === 'SUBMITTED'
                      ? 'bg-blue-500'
                      : 'bg-gray-300'
                  }`}
                >
                  <CheckCircle size={12} className="text-white" />
                </div>

                <Card
                  className="p-5 hover:shadow-md transition-shadow cursor-pointer border border-gray-100/80"
                  onClick={() => {
                    setSelectedDpr(dpr);
                    setShowDetailModal(true);
                  }}
                >
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                        {dpr.site?.name}
                        <span className="text-gray-400 font-normal text-xs">
                          {dpr.site?.project?.name}
                        </span>
                      </h3>
                      <div className="flex items-center gap-4 text-xs text-gray-500 mt-1">
                        <span className="flex items-center gap-1">
                          <Clock size={12} /> {new Date(dpr.report_date).toLocaleDateString()}
                        </span>
                        <span className="flex items-center gap-1">
                          <User size={12} /> {dpr.submitter?.name}
                        </span>
                      </div>
                    </div>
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

                  <p className="text-sm text-gray-700 mb-3 line-clamp-3">{dpr.summary || dpr.work_completed}</p>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {/* Milestone & Area Done */}
                    {dpr.milestone && (
                      <span className="px-2.5 py-1 bg-indigo-50 border border-indigo-100 text-indigo-700 rounded-md font-semibold flex items-center gap-1.5">
                        <Layers size={13} className="text-indigo-600" />
                        {dpr.milestone.name}
                        {dpr.work_completed_area != null && dpr.work_completed_area > 0 && (
                          <span className="bg-white/80 px-1.5 py-0.5 rounded text-[11px] font-bold text-indigo-900">
                            +{dpr.work_completed_area} {dpr.milestone.area_unit || 'sq m'}
                          </span>
                        )}
                      </span>
                    )}

                    {dpr.completion_percentage != null && (
                      <div className="flex items-center gap-1.5 bg-gray-50 px-2.5 py-1 rounded-md border border-gray-100">
                        <div className="w-16 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-primary"
                            style={{ width: `${Math.min(100, dpr.completion_percentage)}%` }}
                          />
                        </div>
                        <span className="font-semibold text-gray-700">
                          {dpr.completion_percentage}% Progress
                        </span>
                      </div>
                    )}

                    {dpr.weather && (
                      <span className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded font-medium">
                        Weather: {dpr.weather}
                      </span>
                    )}

                    {Array.isArray(dpr.material_consumptions) && dpr.material_consumptions.length > 0 && (
                      <span className="px-2 py-0.5 bg-amber-50 text-amber-700 rounded font-medium">
                        {dpr.material_consumptions.length} Materials Logged
                      </span>
                    )}
                  </div>
                </Card>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* CREATE SMART DPR MODAL */}
      {showCreateModal && (
        <SmartDprModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          projectId={filterProjectId || undefined}
          sites={sites}
          onSuccess={() => {
            setShowCreateModal(false);
            loadData();
          }}
        />
      )}

      {/* DETAIL & MEDIA MODAL */}
      {showDetailModal && selectedDpr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="w-full max-w-4xl h-[90vh] flex flex-col overflow-hidden bg-white rounded-2xl shadow-2xl border-0">
            <div className="p-4 border-b flex justify-between items-center bg-gray-50">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  DPR: {selectedDpr.site?.name}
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
                <p className="text-xs text-gray-500 mt-0.5">
                  {new Date(selectedDpr.report_date).toLocaleDateString()} by {selectedDpr.submitter?.name}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {selectedDpr.status === 'DRAFT' && (
                  <Button
                    onClick={() => handleStatusChange(selectedDpr, 'SUBMITTED')}
                    variant="primary"
                    size="sm"
                  >
                    Submit Report
                  </Button>
                )}
                {selectedDpr.status === 'SUBMITTED' && (
                  <Button
                    onClick={() => handleStatusChange(selectedDpr, 'APPROVED')}
                    variant="success"
                    size="sm"
                  >
                    Approve
                  </Button>
                )}
                <button
                  onClick={() => setShowDetailModal(false)}
                  className="p-1.5 hover:bg-gray-200 rounded-full transition-colors text-gray-400 hover:text-gray-600 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 flex flex-col md:flex-row gap-6 custom-scrollbar">
              <div className="flex-1 space-y-6">
                {/* Milestone Progress Info */}
                {selectedDpr.milestone && (
                  <div className="p-4 rounded-xl bg-gradient-to-br from-indigo-50/80 to-blue-50/50 border border-indigo-100">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Layers size={16} className="text-indigo-600" />
                        <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                          Linked Milestone: {selectedDpr.milestone.name}
                        </h4>
                      </div>
                      <span className="text-xs font-extrabold text-indigo-700">
                        {selectedDpr.completion_percentage ?? selectedDpr.milestone.progress_percentage}% Overall
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="bg-white/80 p-2.5 rounded-lg border border-indigo-100">
                        <span className="text-gray-500 text-[11px] block">Reported Area Done</span>
                        <strong className="text-indigo-900 text-sm font-bold">
                          {selectedDpr.work_completed_area ?? 0} {selectedDpr.milestone.area_unit || 'sq m'}
                        </strong>
                      </div>
                      <div className="bg-white/80 p-2.5 rounded-lg border border-indigo-100">
                        <span className="text-gray-500 text-[11px] block">Total Milestone Scope</span>
                        <strong className="text-indigo-900 text-sm font-bold">
                          {selectedDpr.milestone.completed_area || 0} / {selectedDpr.milestone.total_area || '—'} {selectedDpr.milestone.area_unit || 'sq m'}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b pb-1 mb-2">
                    Site Work Report & Executive Summary
                  </h4>
                  <p className="text-sm text-gray-800 whitespace-pre-wrap">{selectedDpr.summary || selectedDpr.work_completed}</p>
                </div>

                {selectedDpr.tomorrow_plan && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b pb-1 mb-2">
                      Tomorrow’s Plan
                    </h4>
                    <p className="text-sm text-gray-800 whitespace-pre-wrap">{selectedDpr.tomorrow_plan}</p>
                  </div>
                )}

                {/* Material Consumptions Logged */}
                {selectedDpr.material_consumptions && selectedDpr.material_consumptions.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b pb-1 mb-2">
                      Material Consumption (Committed to Site Inventory)
                    </h4>
                    <ul className="text-sm text-gray-700 space-y-1.5">
                      {selectedDpr.material_consumptions.map((m: any, i: number) => (
                        <li key={i} className="flex justify-between p-2.5 bg-gray-50 rounded-lg border border-gray-100">
                          <span className="font-semibold text-gray-800">{m.material?.name || m.name}</span>
                          <span className="font-extrabold text-indigo-700">
                            {m.quantity} {m.unit || m.material?.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Labour Auto Summary */}
                {selectedDpr.attendance_data && typeof selectedDpr.attendance_data === 'object' && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b pb-1 mb-2">
                      Labour Summary
                    </h4>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="p-2.5 bg-blue-50 rounded-xl text-center">
                        <p className="text-[11px] text-blue-600 font-semibold">Present</p>
                        <p className="text-base font-bold text-blue-900">
                          {selectedDpr.attendance_data.workersPresent || 0}
                        </p>
                      </div>
                      <div className="p-2.5 bg-red-50 rounded-xl text-center">
                        <p className="text-[11px] text-red-600 font-semibold">Absent</p>
                        <p className="text-base font-bold text-red-900">
                          {selectedDpr.attendance_data.workersAbsent || 0}
                        </p>
                      </div>
                      <div className="p-2.5 bg-purple-50 rounded-xl text-center">
                        <p className="text-[11px] text-purple-600 font-semibold">Overtime</p>
                        <p className="text-base font-bold text-purple-900">
                          {selectedDpr.attendance_data.totalOvertime || 0} hrs
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Media & Attachments panel */}
              <div className="w-full md:w-80 bg-gray-50 p-4 rounded-2xl space-y-5 border border-gray-100">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b pb-1 mb-3">
                    Media & Attachments
                  </h4>

                  {/* Attached Photos in report */}
                  {Array.isArray(selectedDpr.photos) && selectedDpr.photos.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 mb-4">
                      {selectedDpr.photos.map((pUrl: string, idx: number) => (
                        <img
                          key={idx}
                          src={pUrl}
                          alt="DPR Evidence"
                          className="w-full h-24 object-cover rounded-xl border border-gray-200"
                        />
                      ))}
                    </div>
                  )}

                  <AttachmentUploader
                    entityType="DPR"
                    entityId={selectedDpr.id}
                    category="Progress Photo"
                    readOnly={selectedDpr.status === 'APPROVED'}
                  />
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
