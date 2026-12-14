import React, { useState, useEffect } from 'react';
import {
  Users,
  Plus,
  Search,
  Phone,
  Calendar,
  IndianRupee,
  Edit2,
  Eye,
  CheckCircle2,
  XCircle,
  X,
  Briefcase,
  AlertCircle,
  Clock,
  CalendarDays,
  FileText,
  UserCheck,
  Building,
  RefreshCw,
} from 'lucide-react';
import { hrmApi, type HrmEmployee } from '@/api/hrm';

export default function HrmEmployeesSection() {
  const [employees, setEmployees] = useState<HrmEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Add / Edit Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<HrmEmployee | null>(null);
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formDesignation, setFormDesignation] = useState('');
  const [formDepartment, setFormDepartment] = useState('');
  const [formEmploymentType, setFormEmploymentType] = useState<'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'CONSULTANT' | 'OWNER' | 'NON_PAYROLL'>('FULL_TIME');
  const [formSalaryFrequency, setFormSalaryFrequency] = useState<'MONTHLY' | 'WEEKLY' | 'DAILY' | 'CONTRACT'>('MONTHLY');
  const [formPayrollEligible, setFormPayrollEligible] = useState(true);
  const [formJoiningDate, setFormJoiningDate] = useState('');
  const [formSalary, setFormSalary] = useState('');
  const [formStatus, setFormStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [syncingTeam, setSyncingTeam] = useState(false);

  // Detail Drawer state
  const [detailEmployee, setDetailEmployee] = useState<HrmEmployee | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<'attendance' | 'leaves' | 'salaries'>('attendance');

  const fetchEmployees = async () => {
    try {
      setLoading(true);
      const res = await hrmApi.getEmployees({
        search: search.trim() || undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
      });
      if (res.data) {
        setEmployees(res.data);
      }
    } catch (err: any) {
      console.error('Failed to load employees:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployees();
  }, [statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchEmployees();
  };

  const handleOpenAdd = () => {
    setEditingEmployee(null);
    setFormName('');
    setFormEmail('');
    setFormPhone('');
    setFormDesignation('');
    setFormDepartment('');
    setFormEmploymentType('FULL_TIME');
    setFormSalaryFrequency('MONTHLY');
    setFormPayrollEligible(true);
    setFormJoiningDate(new Date().toISOString().split('T')[0]);
    setFormSalary('0');
    setFormStatus('ACTIVE');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (emp: HrmEmployee) => {
    setEditingEmployee(emp);
    setFormName(emp.name);
    setFormEmail(emp.email || '');
    setFormPhone(emp.phone || '');
    setFormDesignation(emp.designation || '');
    setFormDepartment(emp.department || '');
    setFormEmploymentType((emp.employment_type as any) || 'FULL_TIME');
    setFormSalaryFrequency((emp.salary_frequency as any) || 'MONTHLY');
    setFormPayrollEligible(emp.payroll_eligible ?? true);
    setFormJoiningDate(
      emp.joining_date ? emp.joining_date.split('T')[0] : new Date().toISOString().split('T')[0]
    );
    setFormSalary(emp.monthly_salary ? String(emp.monthly_salary) : '0');
    setFormStatus(emp.status);
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSyncTeamToHrm = async () => {
    try {
      setSyncingTeam(true);
      const res = await hrmApi.syncTeam();
      await fetchEmployees();
      if (res.data) {
        alert(`HRM Sync complete: ${res.data.created} added, ${res.data.linked} linked, ${res.data.skipped} non-payroll skipped.`);
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to sync ERP/CRM team members');
    } finally {
      setSyncingTeam(false);
    }
  };

  const handleOpenDetail = async (emp: HrmEmployee) => {
    try {
      setDetailLoading(true);
      setDetailEmployee(emp);
      const res = await hrmApi.getEmployee(emp.id);
      if (res.data) {
        setDetailEmployee(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch employee details:', err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleToggleStatus = async (emp: HrmEmployee) => {
    const nextStatus = emp.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const actionLabel = nextStatus === 'ACTIVE' ? 'activate' : 'deactivate';
    if (!confirm(`Are you sure you want to ${actionLabel} ${emp.name}?`)) return;

    try {
      await hrmApi.updateEmployee(emp.id, { status: nextStatus });
      await fetchEmployees();
      if (detailEmployee && detailEmployee.id === emp.id) {
        setDetailEmployee({ ...detailEmployee, status: nextStatus });
      }
    } catch (err: any) {
      alert(err.message || `Failed to ${actionLabel} employee`);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setFormError('Full Name is required.');
      return;
    }
    if (!formJoiningDate) {
      setFormError('Joining Date is required.');
      return;
    }

    const salaryNum = parseFloat(formSalary);
    if (isNaN(salaryNum) || salaryNum < 0) {
      setFormError('Monthly salary must be a valid non-negative number.');
      return;
    }

    setFormSubmitting(true);
    setFormError('');

    try {
      if (editingEmployee) {
        await hrmApi.updateEmployee(editingEmployee.id, {
          name: formName.trim(),
          email: formEmail.trim() || null,
          phone: formPhone.trim() || undefined,
          designation: formDesignation.trim() || undefined,
          department: formDepartment.trim() || undefined,
          employment_type: formEmploymentType,
          salary_frequency: formSalaryFrequency,
          payroll_eligible: formPayrollEligible,
          joining_date: formJoiningDate,
          monthly_salary: salaryNum,
          status: formStatus,
        });
      } else {
        await hrmApi.createEmployee({
          name: formName.trim(),
          email: formEmail.trim() || undefined,
          phone: formPhone.trim() || undefined,
          designation: formDesignation.trim() || undefined,
          department: formDepartment.trim() || undefined,
          employment_type: formEmploymentType,
          salary_frequency: formSalaryFrequency,
          payroll_eligible: formPayrollEligible,
          joining_date: formJoiningDate,
          monthly_salary: salaryNum,
          status: formStatus,
        });
      }

      setIsModalOpen(false);
      await fetchEmployees();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save employee.');
    } finally {
      setFormSubmitting(false);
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

  const activeCount = employees.filter((e) => e.status === 'ACTIVE').length;
  const inactiveCount = employees.filter((e) => e.status === 'INACTIVE').length;

  return (
    <div className="space-y-4">
      {/* Top Filter and Action Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 w-full sm:max-w-md">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name, phone, or designation..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
          />
        </form>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                statusFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              All ({employees.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ACTIVE')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                statusFilter === 'ACTIVE'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Active ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('INACTIVE')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                statusFilter === 'INACTIVE'
                  ? 'bg-white text-slate-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Inactive ({inactiveCount})
            </button>
          </div>

          <button
            type="button"
            onClick={handleSyncTeamToHrm}
            disabled={syncingTeam}
            title="Import ERP & CRM users into HRM without duplicates"
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold text-[#2648E7] bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={13} className={syncingTeam ? 'animate-spin' : ''} />
            <span>{syncingTeam ? 'Syncing...' : 'Sync ERP/CRM Staff'}</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all hover:-translate-y-0.5 active:translate-y-0 shrink-0"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {/* Employees Directory Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-[#2648E7]" />
            <h3 className="text-sm font-bold text-slate-900">Company Employee Directory</h3>
            <span className="text-xs text-slate-400 font-medium">({employees.length} records)</span>
          </div>
          <button
            onClick={fetchEmployees}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            title="Refresh directory"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {loading ? (
          <div className="p-16 text-center">
            <div className="inline-block size-7 border-2 border-[#2648E7] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-slate-400 mt-2 font-medium">Loading employee records...</p>
          </div>
        ) : employees.length === 0 ? (
          <div className="p-16 text-center">
            <Users size={38} className="mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-bold text-slate-800">No employees found</p>
            <p className="text-xs text-slate-400 mt-1">
              Click &quot;Add Employee&quot; above to register your corporate or site management staff.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile View (< 768px) */}
            <div className="md:hidden divide-y divide-slate-100">
              {employees.map((emp) => (
                <div
                  key={emp.id}
                  onClick={() => handleOpenDetail(emp)}
                  className="p-4 space-y-3 cursor-pointer hover:bg-blue-50/20 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-10 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-xs shadow-sm shrink-0">
                        {getInitials(emp.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-slate-900 truncate">{emp.name}</p>
                        <p className="text-xs text-slate-500 font-medium">{emp.designation || 'Staff'}</p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        emp.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      <span className={`size-1.5 rounded-full ${emp.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      {emp.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-bold">Salary</span>
                      <span className="font-bold text-slate-900">₹{emp.monthly_salary?.toLocaleString('en-IN') || 0}/mo</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-bold">Joining Date</span>
                      <span>{emp.joining_date ? new Date(emp.joining_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Phone size={11} /> {emp.phone || 'No phone'}
                    </span>
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => handleOpenDetail(emp)}
                        className="px-2.5 py-1 rounded-xl text-xs font-bold text-[#2648E7] bg-blue-50 hover:bg-blue-100 border border-blue-200/60 transition-colors flex items-center gap-1"
                      >
                        <Eye size={12} />
                        <span>History</span>
                      </button>
                      <button
                        onClick={() => handleOpenEdit(emp)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                        title="Edit"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={() => handleToggleStatus(emp)}
                        title={emp.status === 'ACTIVE' ? 'Deactivate Employee' : 'Activate Employee'}
                        className={`p-1.5 rounded-lg transition-colors ${
                          emp.status === 'ACTIVE'
                            ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                            : 'text-slate-500 hover:text-emerald-600 hover:bg-emerald-50'
                        }`}
                      >
                        {emp.status === 'ACTIVE' ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Designation</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Joining Date</th>
                    <th className="py-3 px-4">Monthly Salary</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {employees.map((emp) => (
                    <tr
                      key={emp.id}
                      onClick={() => handleOpenDetail(emp)}
                      className="hover:bg-blue-50/40 cursor-pointer transition-colors group"
                      title="Click to view employee attendance, leave, and salary history"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="size-9 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-xs shadow-sm shrink-0">
                            {getInitials(emp.name)}
                          </div>
                          <div>
                            <p className="font-bold text-slate-900 group-hover:text-[#2648E7] transition-colors">
                              {emp.name}
                            </p>
                            <p className="text-[10px] text-slate-400 font-medium">EMP-{emp.id.slice(-6).toUpperCase()}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700">
                        {emp.designation || <span className="text-slate-400 italic">Not specified</span>}
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        {emp.phone ? (
                          <span className="flex items-center gap-1.5">
                            <Phone size={12} className="text-slate-400" />
                            {emp.phone}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-medium">
                        {emp.joining_date
                          ? new Date(emp.joining_date).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—'}
                      </td>
                      <td className="py-3 px-4 font-black text-slate-900">
                        {emp.missing_salary ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            Salary Not Set
                          </span>
                        ) : emp.payroll_eligible === false ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                            Non-Payroll
                          </span>
                        ) : (
                          `₹${emp.monthly_salary ? emp.monthly_salary.toLocaleString('en-IN') : '0'}`
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            emp.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          <span className={`size-1.5 rounded-full ${emp.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                          {emp.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenDetail(emp)}
                            title="View Complete History"
                            className="px-2.5 py-1 rounded-xl text-xs font-bold text-[#2648E7] bg-blue-50 hover:bg-blue-100 border border-blue-200/60 transition-colors flex items-center gap-1"
                          >
                            <Eye size={12} />
                            <span>History</span>
                          </button>
                          <button
                            onClick={() => handleOpenEdit(emp)}
                            title="Edit Employee"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            onClick={() => handleToggleStatus(emp)}
                            title={emp.status === 'ACTIVE' ? 'Deactivate Employee' : 'Activate Employee'}
                            className={`p-1.5 rounded-lg transition-colors ${
                              emp.status === 'ACTIVE'
                                ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                                : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50'
                            }`}
                          >
                            {emp.status === 'ACTIVE' ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Employee Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-[#2648E7] text-white flex items-center justify-center shadow-md shadow-[#2648E7]/30">
                  <Briefcase size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingEmployee ? 'Edit Employee Details' : 'Add New Employee'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    {editingEmployee
                      ? 'Update designation, phone, or monthly salary rate'
                      : 'Register a staff member in your company HRM'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Full Name <span className="text-rose-500">*</span></label>
                  <input
                    type="text"
                    placeholder="e.g. Rajesh Nair"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Work Email (for Salary Slips)</label>
                  <input
                    type="email"
                    placeholder="e.g. rajesh@company.com"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Designation</label>
                  <input
                    type="text"
                    placeholder="e.g. Site Supervisor / Engineer"
                    value={formDesignation}
                    onChange={(e) => setFormDesignation(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Department</label>
                  <input
                    type="text"
                    placeholder="e.g. Site Engineering"
                    value={formDepartment}
                    onChange={(e) => setFormDepartment(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Employment Type</label>
                  <select
                    value={formEmploymentType}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setFormEmploymentType(val);
                      if (['OWNER', 'CONSULTANT', 'NON_PAYROLL'].includes(val)) {
                        setFormPayrollEligible(false);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white outline-none"
                  >
                    <option value="FULL_TIME">Full-Time</option>
                    <option value="PART_TIME">Part-Time</option>
                    <option value="CONTRACT">Contract</option>
                    <option value="CONSULTANT">External Consultant</option>
                    <option value="OWNER">Owner</option>
                    <option value="NON_PAYROLL">Non-Payroll</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Phone Number</label>
                  <input
                    type="text"
                    placeholder="e.g. +91-9820123456"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formPayrollEligible}
                  onChange={(e) => setFormPayrollEligible(e.target.checked)}
                  className="rounded border-slate-300 text-[#2648E7] accent-[#2648E7]"
                />
                <span>Eligible for Payroll &amp; Salary Generation</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Joining Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={formJoiningDate}
                    onChange={(e) => setFormJoiningDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Monthly Salary (₹) <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                      ₹
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      placeholder="e.g. 75000"
                      value={formSalary}
                      onChange={(e) => setFormSalary(e.target.value)}
                      className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
                      required
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Status</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormStatus('ACTIVE')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                      formStatus === 'ACTIVE'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Active Staff
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormStatus('INACTIVE')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                      formStatus === 'INACTIVE'
                        ? 'bg-slate-200 border-slate-300 text-slate-900 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Inactive / Resigned
                  </button>
                </div>
              </div>

              <div className="p-3 bg-blue-50/60 border border-blue-100 rounded-xl text-[11px] text-blue-700 leading-relaxed">
                <strong>Note:</strong> Employee records maintain corporate HRM records separate from CRM/ERP user login accounts.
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
                  disabled={formSubmitting}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all disabled:opacity-50"
                >
                  {formSubmitting ? (
                    <>
                      <div className="size-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{editingEmployee ? 'Save Changes' : 'Create Employee'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Employee Comprehensive History Drawer */}
      {detailEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex justify-end">
          <div className="bg-white w-full max-w-xl h-full shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-300">
            {/* Drawer Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="size-11 rounded-2xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-black text-sm flex items-center justify-center shadow-md shadow-[#2648E7]/30 shrink-0">
                  {getInitials(detailEmployee.name)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{detailEmployee.name}</h3>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        detailEmployee.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {detailEmployee.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    {detailEmployee.designation || 'Staff'} • ₹{detailEmployee.monthly_salary?.toLocaleString('en-IN') || 0}/mo
                  </p>
                </div>
              </div>
              <button
                onClick={() => setDetailEmployee(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Employee Quick Info Cards */}
            <div className="grid grid-cols-2 gap-2 p-4 bg-slate-50/80 border-b border-slate-100 text-xs">
              <div className="p-2.5 bg-white rounded-xl border border-slate-200/80">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Phone Number</span>
                <span className="font-semibold text-slate-800">{detailEmployee.phone || '—'}</span>
              </div>
              <div className="p-2.5 bg-white rounded-xl border border-slate-200/80">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Joining Date</span>
                <span className="font-semibold text-slate-800">
                  {detailEmployee.joining_date
                    ? new Date(detailEmployee.joining_date).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })
                    : '—'}
                </span>
              </div>
            </div>

            {/* History Tabs */}
            <div className="flex border-b border-slate-200 px-4 pt-2 gap-2 bg-white">
              <button
                onClick={() => setDetailTab('attendance')}
                className={`py-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors ${
                  detailTab === 'attendance'
                    ? 'border-[#2648E7] text-[#2648E7]'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Clock size={13} />
                <span>Attendance ({detailEmployee.attendances?.length || 0})</span>
              </button>
              <button
                onClick={() => setDetailTab('leaves')}
                className={`py-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors ${
                  detailTab === 'leaves'
                    ? 'border-[#2648E7] text-[#2648E7]'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <CalendarDays size={13} />
                <span>Leave History ({detailEmployee.leaves?.length || 0})</span>
              </button>
              <button
                onClick={() => setDetailTab('salaries')}
                className={`py-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors ${
                  detailTab === 'salaries'
                    ? 'border-[#2648E7] text-[#2648E7]'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <IndianRupee size={13} />
                <span>Salary Records ({detailEmployee.salaries?.length || 0})</span>
              </button>
            </div>

            {/* History Content */}
            <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
              {detailLoading ? (
                <div className="py-12 text-center">
                  <div className="inline-block size-6 border-2 border-[#2648E7] border-t-transparent rounded-full animate-spin" />
                  <p className="text-xs text-slate-400 mt-2 font-medium">Fetching history...</p>
                </div>
              ) : (
                <>
                  {detailTab === 'attendance' && (
                    <div className="space-y-2">
                      {!detailEmployee.attendances || detailEmployee.attendances.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-8">No attendance records logged yet.</p>
                      ) : (
                        detailEmployee.attendances.map((att: any) => (
                          <div
                            key={att.id}
                            className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs"
                          >
                            <div>
                              <p className="font-bold text-slate-900">
                                {new Date(att.date).toLocaleDateString('en-IN', {
                                  weekday: 'short',
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </p>
                              {att.notes && <p className="text-[11px] text-slate-500 mt-0.5">{att.notes}</p>}
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                att.status === 'PRESENT'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : att.status === 'ABSENT'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              {att.status}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {detailTab === 'leaves' && (
                    <div className="space-y-2">
                      {!detailEmployee.leaves || detailEmployee.leaves.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-8">No leave requests found.</p>
                      ) : (
                        detailEmployee.leaves.map((lv: any) => (
                          <div
                            key={lv.id}
                            className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900">
                                {new Date(lv.leave_date).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  lv.status === 'APPROVED'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : lv.status === 'REJECTED'
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {lv.status}
                              </span>
                            </div>
                            <p className="text-slate-600 font-medium">Type: {lv.leave_type}</p>
                            {lv.reason && <p className="text-slate-500 italic text-[11px]">&quot;{lv.reason}&quot;</p>}
                            {lv.action_by && (
                              <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-200">
                                Reviewed by: {lv.action_by}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {detailTab === 'salaries' && (
                    <div className="space-y-2">
                      {!detailEmployee.salaries || detailEmployee.salaries.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-8">No salary payouts recorded yet.</p>
                      ) : (
                        detailEmployee.salaries.map((sal: any) => (
                          <div
                            key={sal.id}
                            className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900">Month: {sal.payroll_month}</span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                  sal.payment_status === 'PAID'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {sal.payment_status}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1 pt-1 text-[11px] text-slate-600">
                              <div>
                                <span className="text-slate-400 block">Base</span>
                                <span className="font-bold">₹{sal.monthly_salary?.toLocaleString('en-IN')}</span>
                              </div>
                              <div>
                                <span className="text-slate-400 block">Deduction</span>
                                <span className="font-bold text-rose-600">-₹{sal.deduction || 0}</span>
                              </div>
                              <div>
                                <span className="text-slate-400 block">Net Payable</span>
                                <span className="font-black text-emerald-700">₹{sal.final_payable?.toLocaleString('en-IN')}</span>
                              </div>
                            </div>
                            {sal.notes && <p className="text-[10px] text-slate-400 pt-1">{sal.notes}</p>}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <button
                onClick={() => {
                  setDetailEmployee(null);
                  handleOpenEdit(detailEmployee);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 transition-colors flex items-center gap-1.5"
              >
                <Edit2 size={13} />
                <span>Edit Employee</span>
              </button>
              <button
                onClick={() => handleToggleStatus(detailEmployee)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                  detailEmployee.status === 'ACTIVE'
                    ? 'text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                }`}
              >
                {detailEmployee.status === 'ACTIVE' ? 'Deactivate Employee' : 'Activate Employee'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
