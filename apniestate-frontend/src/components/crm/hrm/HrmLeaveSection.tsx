import React, { useState, useEffect } from 'react';
import {
  CalendarDays,
  Plus,
  Filter,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  Users,
  Calendar,
  Clock,
  RefreshCw,
  Check,
} from 'lucide-react';
import {
  hrmApi,
  type HrmLeave,
  type HrmEmployee,
} from '@/api/hrm';

export default function HrmLeaveSection() {
  const [leaves, setLeaves] = useState<HrmLeave[]>([]);
  const [employees, setEmployees] = useState<HrmEmployee[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');

  // Record Leave Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [leaveEmpId, setLeaveEmpId] = useState('');
  const [leaveDate, setLeaveDate] = useState(new Date().toISOString().split('T')[0]);
  const [leaveType, setLeaveType] = useState<'Casual Leave' | 'Sick Leave' | 'Other'>('Casual Leave');
  const [leaveReason, setLeaveReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  const fetchEmployeesList = async () => {
    try {
      const res = await hrmApi.getEmployees({ status: 'ALL' });
      if (res.data) setEmployees(res.data);
    } catch (err) {
      console.error('Failed to load employees for leave filters:', err);
    }
  };

  const fetchLeavesData = async () => {
    try {
      setLoading(true);
      const res = await hrmApi.getLeaves({
        employee_id: selectedEmployeeId !== 'ALL' ? selectedEmployeeId : undefined,
        month: selectedMonth || undefined,
        leave_type: selectedType !== 'ALL' ? selectedType : undefined,
        status: selectedStatus !== 'ALL' ? selectedStatus : undefined,
      });
      if (res.data) {
        setLeaves(res.data);
      }
    } catch (err) {
      console.error('Failed to load leaves:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployeesList();
  }, []);

  useEffect(() => {
    fetchLeavesData();
  }, [selectedEmployeeId, selectedMonth, selectedType, selectedStatus]);

  const activeEmployees = employees.filter((e) => e.status === 'ACTIVE');

  const handleOpenAddModal = () => {
    setLeaveEmpId(activeEmployees.length > 0 ? activeEmployees[0].id : '');
    setLeaveDate(new Date().toISOString().split('T')[0]);
    setLeaveType('Casual Leave');
    setLeaveReason('');
    setModalError('');
    setIsModalOpen(true);
  };

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveEmpId) {
      setModalError('Please select an employee.');
      return;
    }
    if (!leaveDate) {
      setModalError('Leave date is required.');
      return;
    }

    setSubmitting(true);
    setModalError('');

    try {
      await hrmApi.createLeave({
        employee_id: leaveEmpId,
        leave_date: leaveDate,
        leave_type: leaveType,
        reason: leaveReason.trim() || undefined,
      });

      setIsModalOpen(false);
      await fetchLeavesData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to submit leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActionStatus = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    const actionLabel = status === 'APPROVED' ? 'approve' : 'reject';
    if (!confirm(`Are you sure you want to ${actionLabel} this leave request?`)) return;

    try {
      await hrmApi.updateLeaveStatus(id, status);
      await fetchLeavesData();
    } catch (err: any) {
      alert(err.message || `Failed to ${actionLabel} leave request.`);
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

  const pendingCount = leaves.filter((l) => l.status === 'PENDING').length;
  const approvedCount = leaves.filter((l) => l.status === 'APPROVED').length;
  const rejectedCount = leaves.filter((l) => l.status === 'REJECTED').length;

  return (
    <div className="space-y-4">
      {/* Filters and Action Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Employee filter */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl text-xs">
            <Users size={14} className="text-slate-400" />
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

          {/* Month filter */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl text-xs">
            <Calendar size={14} className="text-[#2648E7]" />
            <span className="font-bold text-slate-500">Month:</span>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-transparent font-bold text-slate-900 focus:outline-none text-xs cursor-pointer"
            />
            {selectedMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth('')}
                className="text-slate-400 hover:text-slate-600 ml-1"
                title="Clear month filter"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Leave Type filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl text-xs">
            <Filter size={13} className="text-slate-400" />
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="bg-transparent font-semibold text-slate-800 focus:outline-none text-xs cursor-pointer"
            >
              <option value="ALL">All Types</option>
              <option value="Casual Leave">Casual Leave</option>
              <option value="Sick Leave">Sick Leave</option>
              <option value="Other">Other</option>
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setSelectedStatus('ALL')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                selectedStatus === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatus('PENDING')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                selectedStatus === 'PENDING'
                  ? 'bg-white text-amber-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Pending {pendingCount > 0 && `(${pendingCount})`}
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatus('APPROVED')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                selectedStatus === 'APPROVED'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Approved
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatus('REJECTED')}
              className={`px-2.5 py-1 rounded-lg transition-all ${
                selectedStatus === 'REJECTED'
                  ? 'bg-white text-rose-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Rejected
            </button>
          </div>
        </div>

        <button
          onClick={handleOpenAddModal}
          disabled={activeEmployees.length === 0}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all hover:-translate-y-0.5 active:translate-y-0 shrink-0 disabled:opacity-50 w-full sm:w-auto justify-center"
        >
          <Plus size={15} strokeWidth={2.5} />
          <span>Record Leave Request</span>
        </button>
      </div>

      {/* Leaves Records Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays size={16} className="text-[#2648E7]" />
            <h3 className="text-sm font-bold text-slate-900">Leave Requests & Approvals</h3>
            <span className="text-xs text-slate-400 font-medium">({leaves.length} records)</span>
          </div>
          <button
            onClick={fetchLeavesData}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            title="Refresh"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {loading ? (
          <div className="p-16 text-center">
            <div className="inline-block size-7 border-2 border-[#2648E7] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-slate-400 mt-2 font-medium">Loading leave requests...</p>
          </div>
        ) : leaves.length === 0 ? (
          <div className="p-16 text-center">
            <CalendarDays size={38} className="mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-bold text-slate-800">No leave records match the filters</p>
            <p className="text-xs text-slate-400 mt-1">
              Click &quot;Record Leave Request&quot; above to submit an employee leave application.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile View (< 768px) */}
            <div className="md:hidden divide-y divide-slate-100">
              {leaves.map((lv) => (
                <div key={lv.id} className="p-4 space-y-3 hover:bg-blue-50/20 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="size-9 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-xs shadow-sm shrink-0">
                        {getInitials(lv.employee?.name || 'Staff')}
                      </div>
                      <div>
                        <p className="font-bold text-sm text-slate-900">{lv.employee?.name || 'Staff'}</p>
                        <p className="text-xs text-slate-500 font-medium">{lv.employee?.designation || 'Staff'}</p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        lv.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : lv.status === 'REJECTED'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${
                          lv.status === 'APPROVED'
                            ? 'bg-emerald-500'
                            : lv.status === 'REJECTED'
                            ? 'bg-rose-500'
                            : 'bg-amber-500'
                        }`}
                      />
                      {lv.status}
                    </span>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">
                        {new Date(lv.leave_date).toLocaleDateString('en-IN', {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                      <span className="text-slate-600 font-semibold bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                        {lv.leave_type}
                      </span>
                    </div>
                    {lv.reason && <p className="text-slate-500 italic pt-1">&quot;{lv.reason}&quot;</p>}
                    {lv.action_by && (
                      <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-200">
                        Reviewed by: {lv.action_by}
                      </p>
                    )}
                  </div>

                  {lv.status === 'PENDING' && (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        onClick={() => handleActionStatus(lv.id, 'APPROVED')}
                        className="flex-1 py-1.5 rounded-xl text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors flex items-center justify-center gap-1"
                      >
                        <Check size={13} />
                        <span>Approve</span>
                      </button>
                      <button
                        onClick={() => handleActionStatus(lv.id, 'REJECTED')}
                        className="flex-1 py-1.5 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors flex items-center justify-center gap-1"
                      >
                        <X size={13} />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-4">Leave Date</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Leave Type</th>
                    <th className="py-3 px-4">Reason / Notes</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4">Review Details</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leaves.map((lv) => (
                    <tr key={lv.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                        {new Date(lv.leave_date).toLocaleDateString('en-IN', {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="size-8 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-[11px] shadow-sm shrink-0">
                            {getInitials(lv.employee?.name || 'Staff')}
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 block">{lv.employee?.name || 'Staff'}</span>
                            <span className="text-[10px] text-slate-400 font-medium">EMP-{lv.employee?.id ? lv.employee.id.slice(-6).toUpperCase() : 'EMP'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          {lv.leave_type}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 font-medium max-w-xs truncate">
                        {lv.reason ? `"${lv.reason}"` : <span className="text-slate-300 italic">—</span>}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            lv.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : lv.status === 'REJECTED'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          <span
                            className={`size-1.5 rounded-full ${
                              lv.status === 'APPROVED'
                                ? 'bg-emerald-500'
                                : lv.status === 'REJECTED'
                                ? 'bg-rose-500'
                                : 'bg-amber-500'
                            }`}
                          />
                          {lv.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 text-[11px]">
                        {lv.action_by ? (
                          <div>
                            <p className="font-semibold text-slate-700">{lv.action_by}</p>
                            {lv.action_at && (
                              <p className="text-[10px] text-slate-400">
                                {new Date(lv.action_at).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                })}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Awaiting review</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {lv.status === 'PENDING' ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleActionStatus(lv.id, 'APPROVED')}
                              title="Approve Leave"
                              className="px-2.5 py-1 rounded-xl text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 transition-colors flex items-center gap-1"
                            >
                              <Check size={12} />
                              <span>Approve</span>
                            </button>
                            <button
                              onClick={() => handleActionStatus(lv.id, 'REJECTED')}
                              title="Reject Leave"
                              className="px-2.5 py-1 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200/80 transition-colors flex items-center gap-1"
                            >
                              <X size={12} />
                              <span>Reject</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Processed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Record Leave Request Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-[#2648E7] text-white flex items-center justify-center shadow-md shadow-[#2648E7]/30">
                  <CalendarDays size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Record Leave Request</h3>
                  <p className="text-xs text-slate-500 font-medium">Submit leave for staff member</p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleLeaveSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Employee <span className="text-rose-500">*</span>
                </label>
                <select
                  value={leaveEmpId}
                  onChange={(e) => setLeaveEmpId(e.target.value)}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Leave Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={leaveDate}
                    onChange={(e) => setLeaveDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Leave Type</label>
                  <select
                    value={leaveType}
                    onChange={(e: any) => setLeaveType(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold"
                  >
                    <option value="Casual Leave">Casual Leave</option>
                    <option value="Sick Leave">Sick Leave</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Reason for Leave</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Attending family function or medical appointment"
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
