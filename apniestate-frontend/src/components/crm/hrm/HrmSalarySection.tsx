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
  FileText,
  Mail,
  Send,
  Lock,
} from 'lucide-react';
import {
  hrmApi,
  type HrmSalary,
  type HrmEmployee,
} from '@/api/hrm';
import UnifiedDocumentEditorModal from '@/components/documents/UnifiedDocumentEditorModal';
import { mapSalaryToDocumentPayload } from '@/utils/documentMappers';
import type { UnifiedDocumentTemplateConfig } from '@/api/documents';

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
  const [allowances, setAllowances] = useState('0');
  const [deduction, setDeduction] = useState('0');
  const [advanceRecovery, setAdvanceRecovery] = useState('0');
  const [paymentStatus, setPaymentStatus] = useState<'PAID' | 'PENDING'>('PENDING');
  const [salaryNotes, setSalaryNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Edit Salary Modal
  const [editingSalary, setEditingSalary] = useState<HrmSalary | null>(null);
  const [editBaseSalary, setEditBaseSalary] = useState('');
  const [editAllowances, setEditAllowances] = useState('0');
  const [editDeduction, setEditDeduction] = useState('');
  const [editAdvanceRecovery, setEditAdvanceRecovery] = useState('');
  const [editPaymentStatus, setEditPaymentStatus] = useState<'PAID' | 'PENDING'>('PENDING');
  const [editNotes, setEditNotes] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  // Mark as Paid Confirmation Modal + Slip Customization
  const [payTarget, setPayTarget] = useState<HrmSalary | null>(null);
  const [payDate, setPayDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [payMethod, setPayMethod] = useState<'BANK_TRANSFER' | 'UPI' | 'CASH' | 'CHEQUE' | 'OTHER'>('BANK_TRANSFER');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payCustomTemplate, setPayCustomTemplate] = useState<Partial<UnifiedDocumentTemplateConfig> | null>(null);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payError, setPayError] = useState('');

  // Unified Document Slip Editor/Preview state
  const [slipTarget, setSlipTarget] = useState<HrmSalary | null>(null);
  const [retryingEmailId, setRetryingEmailId] = useState<string | null>(null);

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
    setAllowances('0');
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
    (parseFloat(baseSalary) || 0) + (parseFloat(allowances) || 0) - (parseFloat(deduction) || 0) - (parseFloat(advanceRecovery) || 0)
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

    const allowNum = parseFloat(allowances) || 0;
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
        allowances: allowNum,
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
    setEditAllowances(String(sal.allowances || 0));
    setEditDeduction(String(sal.deduction || 0));
    setEditAdvanceRecovery(String(sal.advance || 0));
    setEditPaymentStatus(sal.payment_status);
    setEditNotes(sal.notes || '');
    setEditError('');
  };

  const editComputedFinalPayable = Math.max(
    0,
    (parseFloat(editBaseSalary) || 0) + (parseFloat(editAllowances) || 0) - (parseFloat(editDeduction) || 0) - (parseFloat(editAdvanceRecovery) || 0)
  );

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSalary) return;

    const salaryNum = parseFloat(editBaseSalary);
    if (isNaN(salaryNum) || salaryNum < 0) {
      setEditError('Monthly salary must be a non-negative number.');
      return;
    }

    const allowNum = parseFloat(editAllowances) || 0;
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
      const payload =
        editingSalary.payment_status === 'PAID'
          ? { notes: editNotes.trim() || undefined }
          : {
              monthly_salary: salaryNum,
              allowances: allowNum,
              deduction: dedNum,
              advance: advNum,
              payment_status: editPaymentStatus,
              notes: editNotes.trim() || undefined,
            };
      await hrmApi.updateSalary(editingSalary.id, payload);

      setEditingSalary(null);
      await fetchSalariesData();
    } catch (err: any) {
      setEditError(err.message || 'Failed to update salary record.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const openMarkPaidModal = (sal: HrmSalary) => {
    setPayTarget(sal);
    setPayDate(new Date().toISOString().split('T')[0]);
    setPayMethod('BANK_TRANSFER');
    setPayReference('');
    setPayNotes(sal.notes || '');
    setPayCustomTemplate(null);
    setPayError('');
  };

  const handleConfirmMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || paySubmitting) return;
    setPaySubmitting(true);
    setPayError('');

    try {
      const res = await hrmApi.markSalaryPaid(payTarget.id, {
        paid_at: payDate,
        payment_method: payMethod,
        transaction_reference: payReference.trim() || undefined,
        notes: payNotes.trim() || undefined,
        template_config: payCustomTemplate || undefined,
      });
      setPayTarget(null);
      await fetchSalariesData();
      if (res.data?.slip_email_status === 'FAILED') {
        alert(
          `Salary marked as PAID, but email delivery failed: ${
            res.data.slip_email_error || 'Unknown SMTP error'
          }. You can retry sending the slip from the Salary table.`
        );
      }
    } catch (err: any) {
      setPayError(err?.message || 'Failed to mark salary as paid.');
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleRetryEmail = async (sal: HrmSalary) => {
    try {
      setRetryingEmailId(sal.id);
      await hrmApi.retrySalaryEmail(sal.id);
      await fetchSalariesData();
    } catch (err: any) {
      alert(err?.message || 'Retry failed');
      await fetchSalariesData();
    } finally {
      setRetryingEmailId(null);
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
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold border flex items-center gap-1.5 ${
                        sal.payment_status === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      <span className={`size-1.5 rounded-full ${sal.payment_status === 'PAID' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                      <span>{sal.payment_status}</span>
                    </span>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-xs space-y-2">
                    <div className="grid grid-cols-4 gap-2 text-center border-b border-slate-200/60 pb-2">
                      <div>
                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Base</span>
                        <span className="font-semibold text-slate-800">₹{sal.monthly_salary?.toLocaleString('en-IN')}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Allow.</span>
                        <span className="font-semibold text-emerald-600">+₹{sal.allowances || 0}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Deduct</span>
                        <span className="font-semibold text-rose-600">-₹{sal.deduction || 0}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Advance</span>
                        <span className="font-semibold text-amber-600">-₹{sal.advance || 0}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-xs font-bold text-slate-700">Net Payable ({sal.payroll_month}):</span>
                      <span className="text-sm font-black text-emerald-700">₹{sal.final_payable?.toLocaleString('en-IN')}</span>
                    </div>

                    {sal.paid_at && (
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Paid: {new Date(sal.paid_at).toLocaleDateString('en-IN')}</span>
                        <span>Slip Email: {sal.slip_email_status || 'PENDING'}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSlipTarget(sal)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold text-[#2648E7] bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors flex items-center gap-1"
                    >
                      <FileText size={12} /> Salary Slip
                    </button>
                    {sal.payment_status !== 'PAID' ? (
                      <>
                        <button
                          onClick={() => handleOpenEditModal(sal)}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 transition-colors flex items-center gap-1"
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                        <button
                          onClick={() => openMarkPaidModal(sal)}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors flex items-center gap-1 shadow-xs"
                        >
                          <Check size={12} /> Mark as Paid
                        </button>
                      </>
                    ) : sal.slip_email_status === 'FAILED' ? (
                      <button
                        onClick={() => handleRetryEmail(sal)}
                        disabled={retryingEmailId === sal.id}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 transition-colors flex items-center gap-1"
                      >
                        <Send size={12} /> {retryingEmailId === sal.id ? 'Sending...' : 'Retry Slip Email'}
                      </button>
                    ) : null}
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
                    <th className="py-3 px-4">Period</th>
                    <th className="py-3 px-4 text-right">Base Salary</th>
                    <th className="py-3 px-4 text-right">Allowances</th>
                    <th className="py-3 px-4 text-right">Deductions</th>
                    <th className="py-3 px-4 text-right font-black text-slate-900">Net Payable</th>
                    <th className="py-3 px-4 text-center">Payment &amp; Date</th>
                    <th className="py-3 px-4 text-center">Salary Slip / Email</th>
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
                            <span className="text-[10px] text-slate-400 font-medium">
                              {sal.employee?.email || `EMP-${sal.employee?.id ? sal.employee.id.slice(-6).toUpperCase() : 'EMP'}`}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 whitespace-nowrap">
                        {sal.payroll_month}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-800">
                        {sal.monthly_salary > 0 ? `₹${sal.monthly_salary.toLocaleString('en-IN')}` : <span className="text-amber-600">₹0 (Unset)</span>}
                      </td>
                      <td className="py-3.5 px-4 text-right text-emerald-700 font-medium">
                        {sal.allowances && sal.allowances > 0 ? `+₹${sal.allowances.toLocaleString('en-IN')}` : '₹0'}
                      </td>
                      <td className="py-3.5 px-4 text-right text-rose-600 font-medium">
                        {(sal.deduction || 0) + (sal.advance || 0) > 0
                          ? `-₹${((sal.deduction || 0) + (sal.advance || 0)).toLocaleString('en-IN')}`
                          : '₹0'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-emerald-700 text-sm">
                        ₹{sal.final_payable ? sal.final_payable.toLocaleString('en-IN') : '0'}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            sal.payment_status === 'PAID'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          <span className={`size-1.5 rounded-full ${sal.payment_status === 'PAID' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                          {sal.payment_status}
                        </span>
                        {sal.paid_at && (
                          <span className="block text-[10px] text-slate-400 mt-0.5">
                            {new Date(sal.paid_at).toLocaleDateString('en-IN')}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSlipTarget(sal)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#2648E7] text-[11px] font-bold transition-colors cursor-pointer"
                          >
                            <FileText size={12} /> View / Edit Slip
                          </button>
                          {sal.payment_status === 'PAID' && (
                            <div className="flex items-center gap-1">
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  sal.slip_email_status === 'SENT'
                                    ? 'text-emerald-700 bg-emerald-50'
                                    : sal.slip_email_status === 'FAILED'
                                    ? 'text-rose-700 bg-rose-50'
                                    : sal.slip_email_status === 'EXCLUDED'
                                    ? 'text-slate-600 bg-slate-100'
                                    : 'text-amber-700 bg-amber-50'
                                }`}
                                title={sal.slip_email_error || undefined}
                              >
                                <Mail size={9} className="inline mr-0.5" />
                                {sal.slip_email_status || 'PENDING'}
                              </span>
                              {sal.slip_email_status === 'FAILED' && (
                                <button
                                  type="button"
                                  onClick={() => handleRetryEmail(sal)}
                                  disabled={retryingEmailId === sal.id}
                                  className="text-[10px] font-bold text-[#2648E7] hover:underline cursor-pointer"
                                >
                                  {retryingEmailId === sal.id ? 'Retrying...' : 'Retry'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {sal.payment_status !== 'PAID' ? (
                            <button
                              type="button"
                              onClick={() => openMarkPaidModal(sal)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                            >
                              <Check size={12} /> Mark as Paid
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] text-slate-400" title="Paid salary amounts locked">
                              <Lock size={11} /> Locked
                            </span>
                          )}
                          <button
                            onClick={() => handleOpenEditModal(sal)}
                            title={sal.payment_status === 'PAID' ? 'View / Edit Notes' : 'Edit Salary Adjustment'}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#2648E7] hover:bg-blue-50 transition-colors cursor-pointer"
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Allowances (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={allowances}
                      onChange={(e) => setAllowances(e.target.value)}
                      className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold text-emerald-700"
                    />
                  </div>
                </div>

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
                    disabled={editingSalary.payment_status === 'PAID'}
                    onChange={(e) => setEditBaseSalary(e.target.value)}
                    className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-bold text-slate-900 disabled:opacity-60"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Allowances (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={editAllowances}
                      disabled={editingSalary.payment_status === 'PAID'}
                      onChange={(e) => setEditAllowances(e.target.value)}
                      className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold text-emerald-700 disabled:opacity-60"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Deductions (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={editDeduction}
                      disabled={editingSalary.payment_status === 'PAID'}
                      onChange={(e) => setEditDeduction(e.target.value)}
                      className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold text-rose-600 disabled:opacity-60"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Adv. Recovery (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={editAdvanceRecovery}
                      disabled={editingSalary.payment_status === 'PAID'}
                      onChange={(e) => setEditAdvanceRecovery(e.target.value)}
                      className="w-full pl-8 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-semibold text-amber-700 disabled:opacity-60"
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

      {/* Mark Salary as Paid Confirmation Dialog */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Confirm Salary Payment</h3>
                <p className="text-[11px] text-slate-500">Generates PDF salary slip and emails employee</p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200/60"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmMarkPaid} className="p-5 space-y-4 text-xs">
              {payError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{payError}</span>
                </div>
              )}

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Employee</span>
                  <span className="font-bold text-slate-900">{payTarget.employee?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Salary Period</span>
                  <span className="font-bold text-slate-800">{payTarget.payroll_month}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Email Delivery To</span>
                  <span className="font-semibold text-slate-700">
                    {payTarget.employee?.email || <span className="text-rose-600">No email on profile</span>}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                  <span className="font-bold text-slate-700">Payable Amount</span>
                  <span className="text-lg font-black text-emerald-700">
                    ₹{payTarget.final_payable.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold outline-none focus:border-[#2648E7]"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Payment Method</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as any)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold outline-none focus:border-[#2648E7]"
                  >
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Transaction Reference / UTR (Optional)</label>
                <input
                  type="text"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  placeholder="e.g. UTR / IMPS / Cheque #"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-[#2648E7]"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setSlipTarget(payTarget)}
                  className="px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-[#2648E7] font-bold hover:bg-blue-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText size={13} /> Preview &amp; Customize Slip
                </button>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed bg-blue-50/50 border border-blue-100 rounded-xl p-2.5">
                This records an external salary payout in the ledger (no money is transferred by this app) and emails the official PDF salary slip.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paySubmitting}
                  className="px-4 py-2 rounded-xl font-bold text-white bg-emerald-600 hover:bg-emerald-700 flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 size={14} />
                  <span>{paySubmitting ? 'Confirming & Sending...' : 'Confirm Mark as Paid'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unified Salary Slip Preview & Customization Modal */}
      {slipTarget && (
        <UnifiedDocumentEditorModal
          isOpen={Boolean(slipTarget)}
          onClose={() => setSlipTarget(null)}
          docType="SALARY_SLIP"
          entityId={slipTarget.id}
          title={`Salary Slip — ${slipTarget.employee?.name || 'Employee'} (${slipTarget.payroll_month})`}
          payload={mapSalaryToDocumentPayload(slipTarget)}
          isFinalized={slipTarget.payment_status === 'PAID'}
          initialTemplateConfig={payCustomTemplate}
          onSaved={(savedConfig) => {
            if (payTarget && payTarget.id === slipTarget.id) {
              setPayCustomTemplate(savedConfig);
            }
          }}
        />
      )}
    </div>
  );
}
