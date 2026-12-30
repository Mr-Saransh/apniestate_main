import React, { useState, useEffect } from 'react';
import { Flag, Calendar, AlertTriangle, CheckCircle2, Plus, X, Loader2, Paperclip } from 'lucide-react';
import { PH, Card, Chip, SrchBar, Button } from '@/components/shared/FigmaComponents';
import { apiClient } from '@/api/client';
import LoadingSpinner from '@/components/shared/LoadingSpinner';
import AttachmentUploader from '@/components/shared/AttachmentUploader';
import { useProject } from '@/context/ProjectContext';
import { getScheduleStatus } from '@/utils/schedule';
import { milestonesApi } from '@/api/milestones';

export default function MilestonesPage() {
  const { activeProjectId } = useProject();
  const [milestones, setMilestones] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Add Milestone Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [mName, setMName] = useState('');
  const [mTargetDate, setMTargetDate] = useState('');
  const [mPlannedStartDate, setMPlannedStartDate] = useState('');
  const [mTotalArea, setMTotalArea] = useState<number | ''>('');
  const [mAreaUnit, setMAreaUnit] = useState('sq m');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [attachmentMilestone, setAttachmentMilestone] = useState<any | null>(null);

  const fetchMilestones = async () => {
    if (!activeProjectId) {
      setMilestones([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.get(`/milestones?project_id=${activeProjectId}`);
      if (res.data) setMilestones(Array.isArray(res.data) ? res.data : []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMilestones();
  }, [activeProjectId]);

  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || !mName.trim() || !mTargetDate) return;
    setIsSubmitting(true);
    setErrorMsg('');
    try {
      await milestonesApi.create({
        project_id: activeProjectId,
        name: mName.trim(),
        planned_start_date: mPlannedStartDate || null,
        planned_end_date: mTargetDate,
        target_date: mTargetDate,
        total_area: mTotalArea !== '' ? Number(mTotalArea) : 0,
        completed_area: 0,
        area_unit: mAreaUnit || 'sq m',
        weight: 1,
      });
      setShowAddModal(false);
      setMName('');
      setMTargetDate('');
      setMPlannedStartDate('');
      setMTotalArea('');
      setMAreaUnit('sq m');
      fetchMilestones();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to create milestone');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) return <LoadingSpinner size="lg" />;

  const filtered = milestones.filter(m => m.name.toLowerCase().includes(search.toLowerCase()) || (m.project?.name || '').toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <PH title="Milestones" sub="Project targets, planned schedules, and actual tracking" />
        <Button
          variant="primary"
          onClick={() => setShowAddModal(true)}
          icon={<Plus size={16} />}
        >
          Add Milestone
        </Button>
      </div>
      
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex-1" onChange={(e: any) => setSearch(e.target.value)}>
          <SrchBar placeholder="Search milestones..." />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {filtered.map(m => {
          const schedule = getScheduleStatus(m);
          return (
            <Card key={m.id} noPad>
              <div className="p-4 flex flex-col h-full gap-3">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <h3 className="font-bold text-sm text-foreground leading-snug">{m.name}</h3>
                    <p className="text-[10px] text-muted-foreground mt-0.5">{m.project?.name || 'Project Milestone'}</p>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border ${schedule.badgeClass}`}>
                    {schedule.label}
                  </span>
                </div>

                <div className="text-xs space-y-1 text-muted-foreground">
                  <div className="flex justify-between">
                    <span className="font-medium">Planned:</span>
                    <span className="text-foreground font-semibold">{schedule.plannedStart} &rarr; {schedule.plannedEnd}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-medium">Actual:</span>
                    <span className="text-foreground font-semibold">{schedule.actualStart} &rarr; {schedule.actualEnd}</span>
                  </div>
                </div>

                {/* Universal Area Progress */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-xs items-center">
                    <span className="text-muted-foreground font-medium">
                      {m.total_area && m.total_area > 0 ? (
                        <span>
                          <strong className="text-foreground font-bold">{m.completed_area || 0}</strong> of <strong className="text-foreground font-bold">{m.total_area}</strong> {m.area_unit || 'sq m'}
                        </span>
                      ) : (
                        <span>Progress</span>
                      )}
                    </span>
                    <span className="font-bold text-foreground text-xs">{m.progress_percentage || 0}%</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${m.status === 'COMPLETED' ? 'bg-emerald-500' : 'bg-[#2648E7]'}`}
                      style={{ width: `${Math.min(100, m.progress_percentage || 0)}%` }}
                    />
                  </div>
                </div>
                
                <div className="mt-auto pt-3 border-t border-border flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <Calendar size={13} className="text-muted-foreground" />
                    <span>Target: {schedule.plannedEnd}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {schedule.status === 'DELAYED' && <span className="text-rose-600 font-bold flex items-center gap-1"><AlertTriangle size={13} /> Delayed</span>}
                    {schedule.status === 'AHEAD' && <span className="text-emerald-600 font-bold flex items-center gap-1"><CheckCircle2 size={13} /> Ahead</span>}
                    {schedule.status === 'ON_TIME' && <span className="text-emerald-600 font-bold flex items-center gap-1"><CheckCircle2 size={13} /> On Time</span>}
                    <button
                      type="button"
                      onClick={() => setAttachmentMilestone(m)}
                      className="text-xs font-semibold text-slate-700 hover:bg-slate-100 px-2.5 py-1 rounded-lg border border-border flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Paperclip size={12} /> Files
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Add Milestone Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h3 className="font-bold text-lg">Add Milestone</h3>
              <button onClick={() => setShowAddModal(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X size={18} /></button>
            </div>
            {errorMsg && (
              <div className="mx-4 mt-3 p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
                {errorMsg}
              </div>
            )}
            <form onSubmit={handleCreateMilestone} className="p-4 space-y-4">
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold mb-1.5">Planned Start Date</label>
                  <input
                    type="date"
                    value={mPlannedStartDate}
                    onChange={e => setMPlannedStartDate(e.target.value)}
                    className="w-full bg-muted border border-transparent rounded-xl px-3 py-2 text-sm outline-none focus:border-[#2648E7] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1.5">Target / End Date *</label>
                  <input
                    required
                    type="date"
                    value={mTargetDate}
                    onChange={e => setMTargetDate(e.target.value)}
                    className="w-full bg-muted border border-transparent rounded-xl px-3 py-2 text-sm outline-none focus:border-[#2648E7] focus:bg-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold mb-1.5">Total Target Area *</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={mTotalArea}
                    onChange={e => setMTotalArea(e.target.value ? Number(e.target.value) : '')}
                    className="w-full bg-muted border border-transparent rounded-xl px-3 py-2 text-sm outline-none focus:border-[#2648E7] focus:bg-white"
                    placeholder="e.g. 1000"
                    required
                  />
                  <p className="text-[11px] text-muted-foreground mt-1">Scope for progress tracking</p>
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1.5">Unit of Measure *</label>
                  <select
                    value={mAreaUnit}
                    onChange={e => setMAreaUnit(e.target.value)}
                    className="w-full bg-muted border border-transparent rounded-xl px-3 py-2 text-sm outline-none focus:border-[#2648E7] focus:bg-white cursor-pointer"
                  >
                    <option value="sq m">sq m (Square Meters)</option>
                    <option value="sq ft">sq ft (Square Feet)</option>
                    <option value="cu m">cu m (Cubic Meters)</option>
                    <option value="rft">rft (Running Feet)</option>
                    <option value="sq yd">sq yd (Square Yards)</option>
                    <option value="units">units (Nos / Units)</option>
                  </select>
                  <p className="text-[11px] text-muted-foreground mt-1">Universal DPR progress unit</p>
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-[#2648E7] text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-md hover:bg-[#1a35b3] disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? <><Loader2 size={16} className="animate-spin" /> Creating...</> : "Create Milestone"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Milestone Files & Photos Modal */}
      {attachmentMilestone && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start gap-3">
              <div>
                <h2 className="text-lg font-bold text-foreground">{attachmentMilestone.name}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Photos & documents attached to this milestone
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAttachmentMilestone(null)}
                className="p-1.5 hover:bg-muted rounded-lg text-muted-foreground cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <AttachmentUploader
              entityType="MILESTONE"
              entityId={attachmentMilestone.id}
              category="Milestone Photo / Doc"
            />
          </div>
        </div>
      )}
    </div>
  );
}
