import React, { useState, useEffect } from 'react';
import {
  IndianRupee,
  Plus,
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  X,
  Edit2,
  Users,
  Check,
  Info,
  RefreshCw,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import {
  hrmApi,
  type HrmSalary,
  type HrmEmployee,
} from '@/api/hrm';

export default function HrmSalarySection() {
  const currentMonthStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  const [month, setMonth] = useState<string>(currentMonthStr());
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [employees, setEmployees] = useState<HrmEmployee[]>([]);
  const [salaries, setSalaries] = useState<HrmSalary[]>([]);
  const [loading, setLoading] = useState(true);

  // Record Salary Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [salaryEmpId, setSalaryEmpId] = useState('');
  const [salaryMonth, setSalaryMonth] = useState(currentMonthStr());
  const [baseSalary, setBaseSalary] = useState('');
  const [deduction, setDeduction] = useState('0');
  const [advanceRecovery, setAdvanceRecovery] = useState('0');
  const [paymentStatus, setPaymentStatus] = useState<'PAID' | 'PENDING'>('PENDING');
  const [salaryNotes, setSalaryNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Edit Salary Modal
  const [editingSalary, setEditingSalary] = useState<HrmSalary | null>(null);
  const [editBaseSalary, setEditBaseSalary] = useState('');
  const [editDeduction, setEditDeduction] = useState('');
  const [editAdvanceRecovery, setEditAdvanceRecovery] = useState('');
  const [editPaymentStatus, setEditPaymentStatus] = useState<'PAID' | 'PENDING'>('PENDING');
  const [editNotes, setEditNotes] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  const fetchEmployeesList = async () => {
    try {
      const res = await hrmApi.getEmployees({ status: 'ALL' });
      if (res.data) setEmployees(res.data);
    } catch (err) {
      console.error('Failed to load employees for salary:', err);
    }
  };

  const fetchSalariesData = async () => {
    try {
      setLoading(true);
      const res = await hrmApi.getSalaries({
        month: month || undefined,
        employee_id: selectedEmployeeId !== 'ALL' ? selectedEmployeeId : undefined,
        payment_status: selectedStatus !== 'ALL' ? selectedStatus : undefined,
      });
      if (res.data) {
        setSalaries(res.data);
      }
    } catch (err) {
      console.error('Failed to load salaries:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployeesList();
  }, []);

  useEffect(() => {
    fetchSalariesData();
  }, [month, selectedEmployeeId, selectedStatus]);

  const activeEmployees = employees.filter((e) => e.status === 'ACTIVE');

  // Handle employee selection in Add modal to fetch configured monthly salary
  const handleEmployeeSelect = (empId: string) => {
    setSalaryEmpId(empId);
    const emp = employees.find((e) => e.id === empId);
    if (emp) {
      setBaseSalary(emp.monthly_salary ? String(emp.monthly_salary) : '0');
    }
  };

  const handleOpenAddModal = () => {
    const defaultEmp = activeEmployees.length > 0 ? activeEmployees[0] : null;
    setSalaryEmpId(defaultEmp ? defaultEmp.id : '');
    setSalaryMonth(month || currentMonthStr());
    setBaseSalary(defaultEmp ? String(defaultEmp.monthly_salary || 0) : '0');
    setDeduction('0');
    setAdvanceRecovery('0');
    setPaymentStatus('PENDING');
    setSalaryNotes('');
    setModalError('');
    setIsModalOpen(true);
  };

  // Live calculation of Final Payable
  const computedFinalPayable = Math.max(
    0,
    (parseFloat(baseSalary) || 0) - (parseFloat(deduction) || 0) - (parseFloat(advanceRecovery) || 0)
  );

  const handleSalarySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!salaryEmpId) {
      setModalError('Please select an employee.');
      return;
    }
    if (!salaryMonth) {
      setModalError('Payroll month is required.');
      return;
    }

    const salaryNum = parseFloat(baseSalary);
    if (isNaN(salaryNum) || salaryNum < 0) {
      setModalError('Monthly salary must be a valid non-negative number.');
      return;
    }

    const dedNum = parseFloat(deduction) || 0;
    if (dedNum < 0) {
      setModalError('Deduction must be a non-negative number.');
      return;
    }

    const advNum = parseFloat(advanceRecovery) || 0;
    if (advNum < 0) {
      setModalError('Advance recovery must be a non-negative number.');
      return;
    }

    setSubmitting(true);
    setModalError('');

    try {
      await hrmApi.createSalary({
        employee_id: salaryEmpId,
        payroll_month: salaryMonth,
        monthly_salary: salaryNum,
        deduction: dedNum,
        advance: advNum,
        payment_status: paymentStatus,
        notes: salaryNotes.trim() || undefined,
      });

      setIsModalOpen(false);
      await fetchSalariesData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to save salary record.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEditModal = (sal: HrmSalary) => {
    setEditingSalary(sal);
    setEditBaseSalary(String(sal.monthly_salary));
    setEditDeduction(String(sal.deduction || 0));
    setEditAdvanceRecovery(String(sal.advance || 0));
    setEditPaymentStatus(sal.payment_status);
    setEditNotes(sal.notes || '');
    setEditError('');
  };

  const editComputedFinalPayable = Math.max(
    0,
    (parseFloat(editBaseSalary) || 0) - (parseFloat(editDeduction) || 0) - (parseFloat(editAdvanceRecovery) || 0)
  );

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSalary) return;

    const salaryNum = parseFloat(editBaseSalary);
    if (isNaN(salaryNum) || salaryNum < 0) {
      setEditError('Monthly salary must be a non-negative number.');
      return;
    }

    const dedNum = parseFloat(editDeduction) || 0;
    if (dedNum < 0) {
      setEditError('Deduction must be a non-negative number.');
      return;
    }

    const advNum = parseFloat(editAdvanceRecovery) || 0;
    if (advNum < 0) {
      setEditError('Advance recovery must be a non-negative number.');
      return;
    }

    setEditSubmitting(true);
    setEditError('');

    try {
      await hrmApi.updateSalary(editingSalary.id, {
        monthly_salary: salaryNum,
        deduction: dedNum,
        advance: advNum,
        payment_status: editPaymentStatus,
        notes: editNotes.trim() || undefined,
      });

      setEditingSalary(null);
      await fetchSalariesData();
    } catch (err: any) {
      setEditError(err.message || 'Failed to update salary record.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleTogglePaymentStatus = async (sal: HrmSalary) => {
    const nextStatus = sal.payment_status === 'PAID' ? 'PENDING' : 'PAID';
    const actionLabel = nextStatus === 'PAID' ? 'mark as Paid' : 'mark as Pending';

    try {
      await hrmApi.updateSalary(sal.id, {
        payment_status: nextStatus,
      });
      await fetchSalariesData();
    } catch (err: any) {
      alert(err.message || `Failed to ${actionLabel}`);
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

  const totalPayableSum = salaries.reduce((acc, s) => acc + (s.final_payable || 0), 0);
  const paidCount = salaries.filter((s) => s.payment_status === 'PAID').length;
  const pendingCount = salaries.filter((s) => s.payment_status === 'PENDING').length;

  return (
    <div className="space-y-4">
      {/* Filters and Action Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {/* Month selector */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl text-xs">
            <Calendar size={14} className="text-[#2648E7]" />
            <span className="font-bold text-slate-500">Payroll Month:</span>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="bg-transparent font-bold text-slate-900 focus:outline-none text-xs cursor-pointer"
            />
          </div>

          {/* Employee Filter */}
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

          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setSelectedStatus('ALL')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                selectedStatus === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatus('PAID')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                selectedStatus === 'PAID'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Paid ({paidCount})
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatus('PENDING')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                selectedStatus === 'PENDING'
                  ? 'bg-white text-amber-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Pending ({pendingCount})
            </button>
          </div>
        </div>

        <button
          onClick={handleOpenAddModal}
          disabled={activeEmployees.length === 0}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all hover:-translate-y-0.5 active:translate-y-0 shrink-0 disabled:opacity-50 w-full sm:w-auto justify-center"
        >
          <Plus size={15} strokeWidth={2.5} />
          <span>Record Monthly Salary</span>
        </button>
      </div>

      {/* Salary Records Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <IndianRupee size={16} className="text-[#2648E7]" />
            <h3 className="text-sm font-bold text-slate-900">Monthly Salary Records</h3>
            <span className="text-xs text-slate-400 font-medium">({salaries.length} records)</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="text-[11px] text-slate-400 font-medium">Total Net Payable: </span>
              <span className="text-xs font-black text-slate-900">₹{totalPayableSum.toLocaleString('en-IN')}</span>
            </div>
            <button
              onClick={fetchSalariesData}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              title="Refresh"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-16 text-center">
            <div className="inline-block size-7 border-2 border-[#2648E7] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-slate-400 mt-2 font-medium">Loading salary records...</p>
          </div>
        ) : salaries.length === 0 ? (
          <div className="p-16 text-center">
            <IndianRupee size={38} className="mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-bold text-slate-800">No salary records found for {month}</p>
            <p className="text-xs text-slate-400 mt-1">
              Click &quot;Record Monthly Salary&quot; above to create employee salary slips.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile View (< 768px) */}
            <div className="md:hidden divide-y divide-slate-100">
              {salaries.map((sal) => (
                <div key={sal.id} className="p-4 space-y-3 hover:bg-blue-50/20 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="size-9 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-xs shadow-sm shrink-0">
                        {getInitials(sal.employee?.name || 'Staff')}
                      </div>
                      <div>
                        <p className="font-bold text-sm text-slate-900">{sal.employee?.name || 'Staff'}</p>
                        <p className="text-xs text-slate-500 font-medium">{sal.employee?.designation || 'Staff'}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleTogglePaymentStatus(sal)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold border flex items-center gap-1.5 transition-colors ${
                        sal.payment_status === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      <span className={`size-1.5 rounded-full ${sal.payment_status === 'PAID' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                      <span>{sal.payment_status}</span>
                    </button>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-xs space-y-2">
                    <div className="grid grid-cols-3 gap-2 text-center border-b border-slate-200/60 pb-2">
                      <div>
                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Base Salary</span>
                        <span className="font-semibold text-slate-800">₹{sal.monthly_salary?.toLocaleString('en-IN')}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Deductions</span>
                        <span className="font-semibold text-rose-600">-₹{sal.deduction || 0}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Adv. Recovery</span>
                        <span className="font-semibold text-amber-600">-₹{sal.advance || 0}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-xs font-bold text-slate-700">Final Net Payable:</span>
                      <span className="text-sm font-black text-emerald-700">₹{sal.final_payable?.toLocaleString('en-IN')}</span>
                    </div>

                    {sal.notes && <p className="text-[11px] text-slate-500 italic">&quot;{sal.notes}&quot;</p>}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      onClick={() => handleOpenEditModal(sal)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 transition-colors flex items-center gap-1.5"
                    >
                      <Edit2 size={12} />
                      <span>Edit Payout</span>
                    </button>
                    <button
                      onClick={() => handleTogglePaymentStatus(sal)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                        sal.payment_status === 'PAID'
                          ? 'text-amber-700 bg-amber-50 border border-amber-200 hover:bg-amber-100'
                          : 'text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      {sal.payment_status === 'PAID' ? 'Set to Pending' : 'Mark as Paid'}
                    </button>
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
                    <th className="py-3 px-4">Payroll Month</th>
                    <th className="py-3 px-4 text-right">Base Salary</th>
                    <th className="py-3 px-4 text-right">Deduction</th>
                    <th className="py-3 px-4 text-right">
                      <div className="flex flex-col items-end">
                        <span>Advance Recovery</span>
                        <span className="text-[9px] text-slate-400 font-normal lowercase">(deducted)</span>
                      </div>
                    </th>
                    <th className="py-3 px-4 text-right font-black text-slate-900">Final Payable</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salaries.map((sal) => (
                    <tr key={sal.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="size-8 rounded-xl bg-gradient-to-tr from-[#2648E7] to-[#4F6DFF] text-white font-bold flex items-center justify-center text-[11px] shadow-sm shrink-0">
                            {getInitials(sal.employee?.name || 'Staff')}
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 block">{sal.employee?.name || 'Staff'}</span>
                            <span className="text-[10px] text-slate-400 font-medium">EMP-{sal.employee?.id ? sal.employee.id.slice(-6).toUpperCase() : 'EMP'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 whitespace-nowrap">
                        {sal.payroll_month}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-800">
                        ₹{sal.monthly_salary ? sal.monthly_salary.toLocaleString('en-IN') : '0'}
                      </td>
                      <td className="py-3.5 px-4 text-right text-rose-600 font-medium">
                        {sal.deduction > 0 ? `-₹${sal.deduction.toLocaleString('en-IN')}` : '₹0'}
                      </td>
                      <td className="py-3.5 px-4 text-right text-amber-700 font-medium">
                        {sal.advance > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            -₹{sal.advance.toLocaleString('en-IN')}
                          </span>
                        ) : (
                          '₹0'
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-emerald-700 text-sm">
                        ₹{sal.final_payable ? sal.final_payable.toLocaleString('en-IN') : '0'}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          onClick={() => handleTogglePaymentStatus(sal)}
                          title={`Click to mark ${sal.payment_status === 'PAID' ? 'PENDING' : 'PAID'}`}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-transform hover:scale-105 active:scale-95 ${
                            sal.payment_status === 'PAID'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          <span className={`size-1.5 rounded-full ${sal.payment_status === 'PAID' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                          {sal.payment_status}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenEditModal(sal)}
                            title="Edit Salary Adjustment"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#2648E7] hover:bg-blue-50 transition-colors"
                          >
                            <Edit2 size={13} />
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

      {/* Record Salary Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-[#2648E7] text-white flex items-center justify-center shadow-md shadow-[#2648E7]/30">
                  <IndianRupee size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Record Monthly Salary</h3>
                  <p className="text-xs text-slate-500 font-medium">Create payroll record for staff member</p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSalarySubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Employee <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={salaryEmpId}
                    onChange={(e) => handleEmployeeSelect(e.target.value)}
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
                    Payroll Month <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="month"
                    value={salaryMonth}
                    onChange={(e) => setSalaryMonth(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Monthly Base Salary (₹) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={baseSalary}
                    onChange={(e) => setBaseSalary(e.target.value)}
                    className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-bold text-slate-900"
                    required
                  />
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Prefilled from employee profile. Can be adjusted for this month if needed.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Deductions (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={deduction}
                      onChange={(e) => setDeduction(e.target.value)}
                      className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold text-rose-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Advance Recovery (₹)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={advanceRecovery}
                      onChange={(e) => setAdvanceRecovery(e.target.value)}
                      className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold text-amber-700"
                    />
                  </div>
                </div>
              </div>

              {/* Informative Advance Recovery Box */}
              <div className="p-2.5 bg-amber-50/70 border border-amber-200 rounded-xl text-[11px] text-amber-800 flex items-start gap-2">
                <Info size={14} className="shrink-0 mt-0.5 text-amber-600" />
                <span>
                  <strong>Advance Recovery:</strong> Represents recovery of earlier salary advances, deducted from this month&apos;s payable amount.
                </span>
              </div>

              {/* Live Final Payable Calculation Card */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>Base Salary:</span>
                  <span className="font-bold text-slate-900">₹{(parseFloat(baseSalary) || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-rose-600">
                  <span>Deduction:</span>
                  <span className="font-bold">-₹{(parseFloat(deduction) || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-amber-700">
                  <span>Advance Recovery:</span>
                  <span className="font-bold">-₹{(parseFloat(advanceRecovery) || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="border-t border-slate-200 pt-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">Final Payable Amount:</span>
                  <span className="text-base font-black text-emerald-700">₹{computedFinalPayable.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Payment Status</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentStatus('PENDING')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                      paymentStatus === 'PENDING'
                        ? 'bg-amber-50 border-amber-300 text-amber-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Pending Approval / Payout
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentStatus('PAID')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                      paymentStatus === 'PAID'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Already Paid
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Notes / Payment Reference</label>
                <input
                  type="text"
                  placeholder="e.g. Bank transfer ref #12345 or processed on 5th"
                  value={salaryNotes}
                  onChange={(e) => setSalaryNotes(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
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
                  {submitting ? 'Recording...' : 'Save Salary Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Salary Modal */}
      {editingSalary && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div>
                <h3 className="text-base font-bold text-slate-900">Adjust Salary Record</h3>
                <p className="text-xs text-slate-500 font-medium">
                  {editingSalary.employee?.name || 'Staff'} • Month: {editingSalary.payroll_month}
                </p>
              </div>
              <button
                onClick={() => setEditingSalary(null)}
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
                <label className="text-xs font-bold text-slate-700 block mb-1">Monthly Base Salary (₹)</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={editBaseSalary}
                    onChange={(e) => setEditBaseSalary(e.target.value)}
                    className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-bold text-slate-900"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Deductions (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={editDeduction}
                      onChange={(e) => setEditDeduction(e.target.value)}
                      className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold text-rose-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Advance Recovery (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={editAdvanceRecovery}
                      onChange={(e) => setEditAdvanceRecovery(e.target.value)}
                      className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold text-amber-700"
                    />
                  </div>
                </div>
              </div>

              {/* Updated Net Payable preview */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold block">
                    Calculated Net Payable
                  </span>
                  <p className="text-base font-black text-emerald-700 mt-0.5">
                    ₹{editComputedFinalPayable.toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold block">
                    Status
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      editPaymentStatus === 'PAID'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {editPaymentStatus}
                  </span>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Payment Status</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditPaymentStatus('PENDING')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                      editPaymentStatus === 'PENDING'
                        ? 'bg-amber-50 border-amber-300 text-amber-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Pending
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditPaymentStatus('PAID')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                      editPaymentStatus === 'PAID'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Paid
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSalary(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all disabled:opacity-50"
                >
                  {editSubmitting ? 'Updating...' : 'Save Adjustments'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
