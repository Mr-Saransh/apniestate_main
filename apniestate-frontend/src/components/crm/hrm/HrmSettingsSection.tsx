import React, { useEffect, useState } from 'react';
import { Settings, Save, Clock, Calendar, IndianRupee, CheckCircle2, Info, AlertCircle } from 'lucide-react';
import { hrmApi, type HrmOrganizationSettings } from '@/api/hrm';

const WEEK_DAYS = [
  { id: 'MON', label: 'Mon' },
  { id: 'TUE', label: 'Tue' },
  { id: 'WED', label: 'Wed' },
  { id: 'THU', label: 'Thu' },
  { id: 'FRI', label: 'Fri' },
  { id: 'SAT', label: 'Sat' },
  { id: 'SUN', label: 'Sun' },
];

const CURRENCY_OPTIONS = [
  { code: 'INR', symbol: '₹', label: 'INR (₹) — Indian Rupee' },
  { code: 'USD', symbol: '$', label: 'USD ($) — US Dollar' },
  { code: 'AED', symbol: 'د.إ', label: 'AED — UAE Dirham' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound' },
];

export default function HrmSettingsSection() {
  const [settings, setSettings] = useState<HrmOrganizationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const res = await hrmApi.getSettings();
        if (res.data) setSettings(res.data);
      } catch (err: any) {
        setError(err?.message || 'Failed to load HRM settings');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const toggleWorkingDay = (dayId: string) => {
    if (!settings) return;
    const isWorking = settings.working_days.includes(dayId);
    const nextWorking = isWorking
      ? settings.working_days.filter((d) => d !== dayId)
      : [...settings.working_days, dayId];
    const nextHolidays = WEEK_DAYS.map((d) => d.id).filter((id) => !nextWorking.includes(id));
    setSettings({
      ...settings,
      working_days: nextWorking,
      weekly_holidays: nextHolidays,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    if (settings.working_days.length === 0) {
      setError('Select at least one working day.');
      return;
    }

    try {
      setSaving(true);
      setError('');
      setSavedMsg('');
      const res = await hrmApi.updateSettings(settings);
      if (res.data) setSettings(res.data);
      setSavedMsg('Organization HRM settings saved.');
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err: any) {
      setError(err?.message || 'Failed to save HRM settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/80 p-12 text-center">
        <div className="inline-block size-6 border-2 border-[#2648E7] border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-slate-500 mt-2 font-medium">Loading HRM organization configuration...</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-[#2648E7]/10 text-[#2648E7] flex items-center justify-center shrink-0">
              <Settings size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Organization HRM &amp; Payroll Settings</h3>
              <p className="text-xs text-slate-500">Applies only to your organization&apos;s attendance and payroll schedule</p>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#2648E7] hover:bg-[#1e3bbd] shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
          >
            <Save size={14} />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {savedMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        {/* Shift Timings & Grace Period */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1.5">
              <Clock size={13} className="text-slate-400" />
              Expected Check-In Time
            </label>
            <input
              type="time"
              value={settings.expected_checkin_time}
              onChange={(e) => setSettings({ ...settings, expected_checkin_time: e.target.value })}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-[#2648E7] outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1.5">
              <Clock size={13} className="text-slate-400" />
              Expected Check-Out Time
            </label>
            <input
              type="time"
              value={settings.expected_checkout_time}
              onChange={(e) => setSettings({ ...settings, expected_checkout_time: e.target.value })}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-[#2648E7] outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 mb-1.5 block">
              Attendance Grace Period (Minutes)
            </label>
            <input
              type="number"
              min={0}
              max={180}
              value={settings.grace_period_minutes}
              onChange={(e) => setSettings({ ...settings, grace_period_minutes: Number(e.target.value) || 0 })}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-[#2648E7] outline-none"
            />
          </div>
        </div>

        {/* Working Days & Weekly Holidays */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Calendar size={13} className="text-slate-400" />
              Working Days (Click to toggle working vs. weekly holiday)
            </label>
            <span className="text-[11px] font-medium text-slate-500">
              Weekly Off: {settings.weekly_holidays.length > 0 ? settings.weekly_holidays.join(', ') : 'None'}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {WEEK_DAYS.map((day) => {
              const active = settings.working_days.includes(day.id);
              return (
                <button
                  key={day.id}
                  type="button"
                  onClick={() => toggleWorkingDay(day.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#2648E7] text-white border-[#2648E7] shadow-xs'
                      : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {day.label} {active ? '· Work' : '· Off'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Payroll Cycle & Currency */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <div>
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1.5">
              <IndianRupee size={13} className="text-slate-400" />
              Salary Cycle
            </label>
            <select
              value={settings.salary_cycle}
              onChange={(e) => setSettings({ ...settings, salary_cycle: e.target.value as any })}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-[#2648E7] outline-none"
            >
              <option value="MONTHLY">Monthly Payroll</option>
              <option value="BIWEEKLY">Bi-Weekly (Every 14 Days)</option>
              <option value="WEEKLY">Weekly Payroll</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 mb-1.5 block">Default Salary Payday (Day of Month)</label>
            <input
              type="number"
              min={1}
              max={28}
              value={settings.salary_payday}
              onChange={(e) => setSettings({ ...settings, salary_payday: Number(e.target.value) || 5 })}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-[#2648E7] outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 mb-1.5 block">Default Payroll Currency</label>
            <select
              value={settings.default_currency}
              onChange={(e) => {
                const opt = CURRENCY_OPTIONS.find((c) => c.code === e.target.value);
                setSettings({
                  ...settings,
                  default_currency: e.target.value,
                  currency_symbol: opt?.symbol || '₹',
                });
              }}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-[#2648E7] outline-none"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Attendance Session Policy Note */}
        <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200/80 flex items-start gap-2.5 text-xs text-slate-700">
          <Info size={16} className="text-[#2648E7] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-slate-900">Explicit Attendance Recording Policy</p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Employee attendance check-in/check-out records remain separate from web browser login sessions so closing a browser tab or session timeout never creates inaccurate attendance entries.
            </p>
          </div>
        </div>
      </div>
    </form>
  );
}
