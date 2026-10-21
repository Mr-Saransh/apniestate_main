import React, { useState, useEffect } from 'react';
import {
  Calendar,
  CheckCircle2,
  XCircle,
  Clock,
  Plus,
  Filter,
  AlertCircle,
  X,
  Edit2,
  Users,
  CalendarDays,
  RefreshCw,
  Check,
  CalendarRange,
  ArrowRight,
} from 'lucide-react';
import {
  hrmApi,
  type HrmAttendance,
  type HrmAttendanceTotals,
  type HrmEmployee,
} from '@/api/hrm';

export default function HrmAttendanceSection() {
  const todayStr = new Date().toISOString().split('T')[0];
  const currentMonthStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  // View Mode: 'today' (default) or 'month' (monthly history)
  const [viewMode, setViewMode] = useState<'today' | 'month'>('today');

  const [month, setMonth] = useState<string>(currentMonthStr());
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('ALL');
  const [employees, setEmployees] = useState<HrmEmployee[]>([]);
  const [attendances, setAttendances] = useState<HrmAttendance[]>([]);
  const [totals, setTotals] = useState<HrmAttendanceTotals>({
    presentDays: 0,
    absentDays: 0,
    halfDays: 0,
    totalRecords: 0,
  });
  const [loading, setLoading] = useState(true);
  const [quickUpdatingId, setQuickUpdatingId] = useState<string | null>(null);

  // Mark Modal
  const [isMarkModalOpen, setIsMarkModalOpen] = useState(false);
  const [markEmpId, setMarkEmpId] = useState('');
  const [markDate, setMarkDate] = useState(todayStr);
  const [markStatus, setMarkStatus] = useState<'PRESENT' | 'ABSENT' | 'HALF_DAY'>('PRESENT');
  const [markNotes, setMarkNotes] = useState('');
  const [markSubmitting, setMarkSubmitting] = useState(false);
  const [markError, setMarkError] = useState('');

  // Edit Modal
  const [editingAtt, setEditingAtt] = useState<HrmAttendance | null>(null);
  const [editStatus, setEditStatus] = useState<'PRESENT' | 'ABSENT' | 'HALF_DAY'>('PRESENT');
  const [editNotes, setEditNotes] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  const fetchEmployeesList = async () => {
    try {
      const res = await hrmApi.getEmployees({ status: 'ALL' });
      if (res.data) setEmployees(res.data);
    } catch (err) {
      console.error('Failed to load employees for filter:', err);
    }
  };

  const fetchAttendanceData = async () => {
    try {
      setLoading(true);
      const params: { date?: string; month?: string; employee_id?: string } = {};

      if (viewMode === 'today') {
        params.date = todayStr;
      } else {
        params.month = month;
        if (selectedEmployeeId !== 'ALL') {
          params.employee_id = selectedEmployeeId;
        }
      }

      const res = await hrmApi.getAttendances(params);
      if (res.data) {
        setAttendances(res.data.attendances);
        setTotals(res.data.totals);
      }
    } catch (err) {
      console.error('Failed to load attendance:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployeesList();
  }, []);

  useEffect(() => {
    fetchAttendanceData();
  }, [viewMode, month, selectedEmployeeId]);

  const activeEmployees = employees.filter((e) => e.status === 'ACTIVE');

  // Quick 1-click status update for today
  const handleQuickMarkToday = async (
    employeeId: string,
    status: 'PRESENT' | 'ABSENT' | 'HALF_DAY',
    existingRecord?: HrmAttendance
  ) => {
    try {
      setQuickUpdatingId(employeeId);
      if (existingRecord) {
        await hrmApi.updateAttendance(existingRecord.id, { status });
      } else {
        await hrmApi.markAttendance({
          employee_id: employeeId,
          date: todayStr,
          status,
        });
      }
      await fetchAttendanceData();
    } catch (err: any) {
      alert(err.message || 'Failed to update attendance status.');
    } finally {
      setQuickUpdatingId(null);
    }
  };

  const handleOpenMarkModal = () => {
    setMarkEmpId(activeEmployees.length > 0 ? activeEmployees[0].id : '');
    setMarkDate(todayStr);
    setMarkStatus('PRESENT');
    setMarkNotes('');
    setMarkError('');
    setIsMarkModalOpen(true);
  };

  const handleMarkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!markEmpId) {
      setMarkError('Please select an employee.');
      return;
    }
    if (!markDate) {
      setMarkError('Date is required.');
      return;
    }

    setMarkSubmitting(true);
    setMarkError('');

    try {
      await hrmApi.markAttendance({
        employee_id: markEmpId,
        date: markDate,
        status: markStatus,
        notes: markNotes.trim() || undefined,
      });

      setIsMarkModalOpen(false);
      await fetchAttendanceData();
    } catch (err: any) {
      setMarkError(err.message || 'Failed to mark attendance.');
    } finally {
      setMarkSubmitting(false);
    }
  };

  const handleOpenEditModal = (att: HrmAttendance) => {
    setEditingAtt(att);
    setEditStatus(att.status);
    setEditNotes(att.notes || '');
    setEditError('');
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAtt) return;

    setEditSubmitting(true);
    setEditError('');

    try {
      await hrmApi.updateAttendance(editingAtt.id, {
        status: editStatus,
        notes: editNotes.trim() || undefined,
      });

      setEditingAtt(null);
      await fetchAttendanceData();
    } catch (err: any) {
      setEditError(err.message || 'Failed to update attendance.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  // Map today's attendance records by employee_id for easy lookup
  const todayAttendanceMap: Record<string, HrmAttendance> = {};
  if (viewMode === 'today') {
    attendances.forEach((att) => {
      todayAttendanceMap[att.employee_id] = att;
    });
  }

  const todayPresentCount = attendances.filter((a) => a.status === 'PRESENT').length;
  const todayHalfDayCount = attendances.filter((a) => a.status === 'HALF_DAY').length;
  const todayAbsentCount = attendances.filter((a) => a.status === 'ABSENT').length;
  const todayUnmarkedCount = Math.max(0, activeEmployees.length - attendances.length);

  const formattedToday = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* View Switcher: Today's Attendance vs Monthly History */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm">
        {/* Toggle Pills */}
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setViewMode('today')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg transition-all ${
              viewMode === 'today'
                ? 'bg-[#2648E7] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar size={14} />
            <span>Today&apos;s Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('month')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg transition-all ${
              viewMode === 'month'
                ? 'bg-[#2648E7] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarRange size={14} />
            <span>Monthly View & History</span>
          </button>
        </div>

        {/* Filters if in Monthly view, or Date Badge if in Today view */}
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-between sm:justify-end">
          {viewMode === 'today' ? (
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
              <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{formattedToday}</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {/* Month selector */}
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs">
                <Calendar size={13} className="text-[#2648E7]" />
                <span className="font-bold text-slate-500">Month:</span>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="bg-transparent font-bold text-slate-900 focus:outline-none text-xs cursor-pointer"
                />
              </div>

              {/* Employee Filter */}
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs">
                <Users size={13} className="text-slate-400" />
                <select
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  className="bg-transparent font-semibold text-slate-800 focus:outline-none text-xs cursor-pointer"
                >
                  <option value="ALL">All Employees ({employees.length})</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} {emp.status === 'INACTIVE' ? '(Inactive)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <button
            onClick={handleOpenMarkModal}
            disabled={activeEmployees.length === 0}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all hover:-translate-y-0.5 active:translate-y-0 shrink-0 disabled:opacity-50"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>Mark Attendance</span>
          </button>
        </div>
      </div>

      {/* ─── TODAY'S ATTENDANCE VIEW (DEFAULT) ─────────────────── */}
      {viewMode === 'today' && (
        <div className="space-y-4">
          {/* Today's KPI Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-between hover:border-emerald-200 transition-colors">
              <div>
                <span className="text-xs font-bold text-slate-500">Present Today</span>
                <p className="text-2xl font-black text-emerald-600 tracking-tight mt-1">
                  {todayPresentCount}
                </p>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5">Staff on duty</p>
              </div>
              <div className="size-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 size={18} />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-between hover:border-amber-200 transition-colors">
              <div>
                <span className="text-xs font-bold text-slate-500">Half Day Today</span>
                <p className="text-2xl font-black text-amber-600 tracking-tight mt-1">
                  {todayHalfDayCount}
                </p>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5">Half day presence</p>
              </div>
              <div className="size-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Clock size={18} />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-between hover:border-rose-200 transition-colors">
              <div>
                <span className="text-xs font-bold text-slate-500">Absent Today</span>
                <p className="text-2xl font-black text-rose-600 tracking-tight mt-1">
                  {todayAbsentCount}
                </p>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5">Recorded absences</p>
              </div>
              <div className="size-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <XCircle size={18} />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-between hover:border-blue-200 transition-colors">
              <div>
                <span className="text-xs font-bold text-slate-500">Active Staff</span>
                <p className="text-2xl font-black text-slate-900 tracking-tight mt-1">
                  {activeEmployees.length}
                </p>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                  {todayUnmarkedCount > 0 ? `${todayUnmarkedCount} not marked yet` : 'All marked for today'}
                </p>
              </div>
              <div className="size-9 rounded-xl bg-blue-50 text-[#2648E7] flex items-center justify-center shrink-0">
                <Users size={18} />
              </div>
            </div>
          </div>

          {/* Today's Staff Attendance Table */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/40">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-[#2648E7]" />
                <h3 className="text-sm font-bold text-slate-900">Today&apos;s Staff Attendance</h3>
                <span className="text-xs text-slate-400 font-medium">({activeEmployees.length} staff members)</span>
              </div>
              <button
                onClick={fetchAttendanceData}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                title="Refresh today's attendance"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>

            {loading ? (
              <div className="p-16 text-center">
                <div className="inline-block size-7 border-2 border-[#2648E7] border-t-transparent rounded-full animate-spin" />
                <p className="text-xs text-slate-400 mt-2 font-medium">Loading today&apos;s attendance...</p>
              </div>
            ) : activeEmployees.length === 0 ? (
              <div className="p-16 text-center">
                <Users size={38} className="mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-bold text-slate-800">No active employees found</p>
                <p className="text-xs text-slate-400 mt-1">
                  Please add employees in the Employees workspace first.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile View for Today (< 768px) */}
                <div className="md:hidden divide-y divide-slate-100">
                  {activeEmployees.map((emp) => {
                    const att = todayAttendanceMap[emp.id];
                    const isUpdating = quickUpdatingId === emp.id;

                    return (
                      <div key={emp.id} className="p-4 space-y-3 hover:bg-blue-50/20 transition-colors">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <div className="size-9 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-xs shadow-sm shrink-0">
                              {getInitials(emp.name)}
                            </div>
                            <div>
                              <p className="font-bold text-sm text-slate-900">{emp.name}</p>
                              <p className="text-xs text-slate-500 font-medium">{emp.designation || 'Staff'}</p>
                            </div>
                          </div>

                          {att ? (
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                                att.status === 'PRESENT'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : att.status === 'ABSENT'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              <span
                                className={`size-1.5 rounded-full ${
                                  att.status === 'PRESENT'
                                    ? 'bg-emerald-500'
                                    : att.status === 'ABSENT'
                                    ? 'bg-rose-500'
                                    : 'bg-amber-500'
                                }`}
                              />
                              {att.status}
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                              Not Marked
                            </span>
                          )}
                        </div>

                        {att?.notes && (
                          <p className="text-xs text-slate-500 italic bg-slate-50 p-2 rounded-xl border border-slate-100">
                            &quot;{att.notes}&quot;
                          </p>
                        )}

                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleQuickMarkToday(emp.id, 'PRESENT', att)}
                            className={`flex-1 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                              att?.status === 'PRESENT'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                          >
                            Present
                          </button>
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleQuickMarkToday(emp.id, 'HALF_DAY', att)}
                            className={`flex-1 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                              att?.status === 'HALF_DAY'
                                ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-amber-50 hover:text-amber-700'
                            }`}
                          >
                            Half Day
                          </button>
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleQuickMarkToday(emp.id, 'ABSENT', att)}
                            className={`flex-1 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                              att?.status === 'ABSENT'
                                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50 hover:text-rose-700'
                            }`}
                          >
                            Absent
                          </button>
                          {att && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(att)}
                              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 border border-slate-200"
                              title="Edit / Notes"
                            >
                              <Edit2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table for Today (>= 768px) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/60 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                        <th className="py-3 px-4">Employee</th>
                        <th className="py-3 px-4">Designation</th>
                        <th className="py-3 px-4 text-center">Today&apos;s Status</th>
                        <th className="py-3 px-4">Today&apos;s Notes / Remark</th>
                        <th className="py-3 px-4 text-right">Quick Mark / Change Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeEmployees.map((emp) => {
                        const att = todayAttendanceMap[emp.id];
                        const isUpdating = quickUpdatingId === emp.id;

                        return (
                          <tr key={emp.id} className="hover:bg-blue-50/30 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3">
                                <div className="size-9 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-xs shadow-sm shrink-0">
                                  {getInitials(emp.name)}
                                </div>
                                <div>
                                  <span className="font-bold text-slate-900 block">{emp.name}</span>
                                  <span className="text-[10px] text-slate-400 font-medium">EMP-{emp.id.slice(-6).toUpperCase()}</span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-slate-700">
                              {emp.designation || 'Staff'}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {att ? (
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                    att.status === 'PRESENT'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : att.status === 'ABSENT'
                                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                                  }`}
                                >
                                  <span
                                    className={`size-1.5 rounded-full ${
                                      att.status === 'PRESENT'
                                        ? 'bg-emerald-500'
                                        : att.status === 'ABSENT'
                                        ? 'bg-rose-500'
                                        : 'bg-amber-500'
                                    }`}
                                  />
                                  {att.status}
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                                  Not Marked
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-slate-600 font-medium max-w-xs truncate">
                              {att?.notes ? (
                                <span className="italic">&quot;{att.notes}&quot;</span>
                              ) : (
                                <span className="text-slate-300 italic">—</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  onClick={() => handleQuickMarkToday(emp.id, 'PRESENT', att)}
                                  className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-all ${
                                    att?.status === 'PRESENT'
                                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700'
                                  }`}
                                >
                                  Present
                                </button>
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  onClick={() => handleQuickMarkToday(emp.id, 'HALF_DAY', att)}
                                  className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-all ${
                                    att?.status === 'HALF_DAY'
                                      ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-amber-50 hover:text-amber-700'
                                  }`}
                                >
                                  Half Day
                                </button>
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  onClick={() => handleQuickMarkToday(emp.id, 'ABSENT', att)}
                                  className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-all ${
                                    att?.status === 'ABSENT'
                                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50 hover:text-rose-700'
                                  }`}
                                >
                                  Absent
                                </button>
                                {att && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditModal(att)}
                                    title="Edit Note or Correction"
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                                  >
                                    <Edit2 size={13} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ─── MONTHLY VIEW & HISTORY ────────────────────────────── */}
      {viewMode === 'month' && (
        <div className="space-y-4">
          {/* Monthly Summary Totals Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-between hover:border-emerald-200 transition-colors">
              <div>
                <span className="text-xs font-bold text-slate-500">Present Days</span>
                <p className="text-2xl font-black text-emerald-600 tracking-tight mt-1">{totals.presentDays}</p>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5">Month presence</p>
              </div>
              <div className="size-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 size={18} />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-between hover:border-rose-200 transition-colors">
              <div>
                <span className="text-xs font-bold text-slate-500">Absent Days</span>
                <p className="text-2xl font-black text-rose-600 tracking-tight mt-1">{totals.absentDays}</p>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5">Month absences</p>
              </div>
              <div className="size-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <XCircle size={18} />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-between hover:border-amber-200 transition-colors">
              <div>
                <span className="text-xs font-bold text-slate-500">Half Days</span>
                <p className="text-2xl font-black text-amber-600 tracking-tight mt-1">{totals.halfDays}</p>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5">Month half days</p>
              </div>
              <div className="size-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Clock size={18} />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-between hover:border-blue-200 transition-colors">
              <div>
                <span className="text-xs font-bold text-slate-500">Total Entries</span>
                <p className="text-2xl font-black text-slate-900 tracking-tight mt-1">{totals.totalRecords}</p>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5">Logs for {month}</p>
              </div>
              <div className="size-9 rounded-xl bg-blue-50 text-[#2648E7] flex items-center justify-center shrink-0">
                <Calendar size={18} />
              </div>
            </div>
          </div>

          {/* Monthly Attendance Records Table */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/40">
              <div className="flex items-center gap-2">
                <CalendarRange size={16} className="text-[#2648E7]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Monthly Logs ({month})
                </h3>
                <span className="text-xs text-slate-400 font-medium">({attendances.length} records)</span>
              </div>
              <button
                onClick={fetchAttendanceData}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                title="Refresh"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>

            {loading ? (
              <div className="p-16 text-center">
                <div className="inline-block size-7 border-2 border-[#2648E7] border-t-transparent rounded-full animate-spin" />
                <p className="text-xs text-slate-400 mt-2 font-medium">Loading monthly logs...</p>
              </div>
            ) : attendances.length === 0 ? (
              <div className="p-16 text-center">
                <Clock size={38} className="mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-bold text-slate-800">No attendance records found for {month}</p>
                <p className="text-xs text-slate-400 mt-1">
                  Adjust your month or employee filter above.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile View for Month (< 768px) */}
                <div className="md:hidden divide-y divide-slate-100">
                  {attendances.map((att) => (
                    <div key={att.id} className="p-4 space-y-2 hover:bg-blue-50/20 transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div className="size-9 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-xs shadow-sm shrink-0">
                            {getInitials(att.employee?.name || 'Staff')}
                          </div>
                          <div>
                            <p className="font-bold text-sm text-slate-900">{att.employee?.name || 'Staff'}</p>
                            <p className="text-xs text-slate-500 font-medium">{att.employee?.designation || 'Staff'}</p>
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            att.status === 'PRESENT'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : att.status === 'ABSENT'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {att.status === 'PRESENT' && <CheckCircle2 size={12} />}
                          {att.status === 'ABSENT' && <XCircle size={12} />}
                          {att.status === 'HALF_DAY' && <Clock size={12} />}
                          {att.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                        <span className="font-semibold text-slate-700">
                          {new Date(att.date).toLocaleDateString('en-IN', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                        <button
                          onClick={() => handleOpenEditModal(att)}
                          className="px-2.5 py-1 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors flex items-center gap-1"
                        >
                          <Edit2 size={12} />
                          <span>Edit</span>
                        </button>
                      </div>
                      {att.notes && (
                        <p className="text-xs text-slate-500 italic bg-slate-50 p-2 rounded-xl border border-slate-100">
                          &quot;{att.notes}&quot;
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Desktop Table for Month (>= 768px) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/60 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Employee</th>
                        <th className="py-3 px-4">Designation</th>
                        <th className="py-3 px-4 text-center">Status</th>
                        <th className="py-3 px-4">Notes / Activity</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {attendances.map((att) => (
                        <tr key={att.id} className="hover:bg-blue-50/30 transition-colors">
                          <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                            {new Date(att.date).toLocaleDateString('en-IN', {
                              weekday: 'short',
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              <div className="size-8 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-[11px] shadow-sm shrink-0">
                                {getInitials(att.employee?.name || 'Staff')}
                              </div>
                              <div>
                                <span className="font-bold text-slate-900 block">{att.employee?.name || 'Staff'}</span>
                                <span className="text-[10px] text-slate-400 font-medium">EMP-{att.employee?.id ? att.employee.id.slice(-6).toUpperCase() : 'EMP'}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-medium text-slate-600">
                            {att.employee?.designation || 'Staff'}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                att.status === 'PRESENT'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : att.status === 'ABSENT'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              <span
                                className={`size-1.5 rounded-full ${
                                  att.status === 'PRESENT'
                                    ? 'bg-emerald-500'
                                    : att.status === 'ABSENT'
                                    ? 'bg-rose-500'
                                    : 'bg-amber-500'
                                }`}
                              />
                              {att.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 font-medium max-w-xs truncate">
                            {att.notes || <span className="text-slate-300 italic">—</span>}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              onClick={() => handleOpenEditModal(att)}
                              className="px-2.5 py-1 rounded-xl text-xs font-bold text-slate-600 hover:text-[#2648E7] hover:bg-blue-50 border border-slate-200 transition-colors inline-flex items-center gap-1"
                            >
                              <Edit2 size={12} />
                              <span>Edit</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Mark Attendance Modal (Supports marking for any date) */}
      {isMarkModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-[#2648E7] text-white flex items-center justify-center shadow-md shadow-[#2648E7]/30">
                  <Clock size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Mark Staff Attendance</h3>
                  <p className="text-xs text-slate-500 font-medium">Record attendance for a staff member</p>
                </div>
              </div>
              <button
                onClick={() => setIsMarkModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleMarkSubmit} className="p-6 space-y-4">
              {markError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{markError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Select Employee <span className="text-rose-500">*</span>
                </label>
                <select
                  value={markEmpId}
                  onChange={(e) => setMarkEmpId(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold"
                  required
                >
                  <option value="">Choose employee...</option>
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.designation || 'Staff'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Attendance Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={markDate}
                  onChange={(e) => setMarkDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">
                  Attendance Status <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setMarkStatus('PRESENT')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all flex flex-col items-center gap-1 ${
                      markStatus === 'PRESENT'
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <CheckCircle2 size={16} className={markStatus === 'PRESENT' ? 'text-emerald-600' : 'text-slate-400'} />
                    <span>Present</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMarkStatus('HALF_DAY')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all flex flex-col items-center gap-1 ${
                      markStatus === 'HALF_DAY'
                        ? 'bg-amber-50 border-amber-400 text-amber-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Clock size={16} className={markStatus === 'HALF_DAY' ? 'text-amber-600' : 'text-slate-400'} />
                    <span>Half Day</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMarkStatus('ABSENT')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all flex flex-col items-center gap-1 ${
                      markStatus === 'ABSENT'
                        ? 'bg-rose-50 border-rose-400 text-rose-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <XCircle size={16} className={markStatus === 'ABSENT' ? 'text-rose-600' : 'text-slate-400'} />
                    <span>Absent</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Notes / Remarks (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="e.g. On-site project inspection or client visit"
                  value={markNotes}
                  onChange={(e) => setMarkNotes(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsMarkModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={markSubmitting}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all disabled:opacity-50"
                >
                  {markSubmitting ? 'Saving...' : 'Record Attendance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Attendance Modal */}
      {editingAtt && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div>
                <h3 className="text-base font-bold text-slate-900">Correct Attendance Record</h3>
                <p className="text-xs text-slate-500 font-medium">
                  {editingAtt.employee?.name || 'Staff'} • {new Date(editingAtt.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
              </div>
              <button
                onClick={() => setEditingAtt(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
              {editError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">Updated Status</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditStatus('PRESENT')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all flex flex-col items-center gap-1 ${
                      editStatus === 'PRESENT'
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <CheckCircle2 size={16} className={editStatus === 'PRESENT' ? 'text-emerald-600' : 'text-slate-400'} />
                    <span>Present</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditStatus('HALF_DAY')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all flex flex-col items-center gap-1 ${
                      editStatus === 'HALF_DAY'
                        ? 'bg-amber-50 border-amber-400 text-amber-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Clock size={16} className={editStatus === 'HALF_DAY' ? 'text-amber-600' : 'text-slate-400'} />
                    <span>Half Day</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditStatus('ABSENT')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all flex flex-col items-center gap-1 ${
                      editStatus === 'ABSENT'
                        ? 'bg-rose-50 border-rose-400 text-rose-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <XCircle size={16} className={editStatus === 'ABSENT' ? 'text-rose-600' : 'text-slate-400'} />
                    <span>Absent</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Reason for correction / Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all resize-none"
                  placeholder="e.g. Corrected site duty entry"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAtt(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all disabled:opacity-50"
                >
                  {editSubmitting ? 'Updating...' : 'Save Correction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
