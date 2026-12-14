import React, { useEffect, useState } from 'react';
import { Mail, CheckCircle2, AlertCircle, Clock, Save } from 'lucide-react';
import { apiClient } from '@/api/client';

interface WeeklyReportState {
  preferences: {
    enabled: boolean;
    schedule_label: string;
  };
  excluded_emails: string[];
  central_exclusions: string[];
  recipient_email: string | null;
  logs: {
    id: string;
    recipient_email: string;
    subject: string;
    status: 'SENT' | 'FAILED' | 'EXCLUDED' | 'SKIPPED';
    error_message?: string | null;
    sent_at?: string | null;
    created_at: string;
  }[];
  preview?: {
    weekLabel: string;
    isoWeekKey: string;
    projects: { activeCount: number; completedCount: number };
    finance: { weeklyExpenseTotal: number; overallProjectExpenseTotal: number; outstandingPaymentsAmount: number };
    milestones: { completedInWeekCount: number; pendingCount: number; overdueCount: number };
  } | null;
}

export default function WeeklyReportSettingsCard() {
  const [data, setData] = useState<WeeklyReportState | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [excludedInput, setExcludedInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const res = await apiClient.get<WeeklyReportState>('/reports/weekly-preferences', { noCache: true });
        if (res.data) {
          setData(res.data);
          setEnabled(res.data.preferences.enabled);
          setExcludedInput((res.data.excluded_emails || []).join(', '));
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to load weekly report preferences');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleSave = async () => {
    try {
      setSaving(true);
      setError('');
      setSavedMsg('');
      const excludedList = excludedInput
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@'));
      await apiClient.put('/reports/weekly-preferences', {
        enabled,
        excluded_emails: excludedList,
      });
      setSavedMsg('Weekly report settings saved.');
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err: any) {
      setError(err?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-sm text-xs text-slate-500">
        Loading weekly executive report settings...
      </div>
    );
  }

  return (
    <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-slate-900 font-black text-sm uppercase tracking-wider">
          <Mail size={18} className="text-[#2648E7]" />
          <span>Automated Weekly Builder Reports</span>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-3.5 py-2 rounded-xl bg-[#2648E7] text-white text-xs font-bold hover:bg-[#1e3bbd] flex items-center gap-1.5 cursor-pointer disabled:opacity-60 self-start"
        >
          <Save size={13} /> {saving ? 'Saving...' : 'Save Report Preferences'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertCircle size={14} /> {error}
        </div>
      )}
      {savedMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
          <CheckCircle2 size={14} /> {savedMsg}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-slate-900">
            Receive Weekly Organization Digest ({data?.preferences?.schedule_label || 'Every Monday at 9:00 AM IST'})
          </p>
          <p className="text-[11px] text-slate-500">
            Sent exclusively to your active Builder email ({data?.recipient_email || 'No email on profile'}) covering your organization&apos;s previous completed week.
          </p>
          {data?.recipient_email?.toLowerCase() === 'admin@gmail.com' && (
            <p className="text-[11px] font-bold text-amber-700 mt-1">
              Note: Demo account admin@gmail.com is centrally excluded from application emails.
            </p>
          )}
        </div>

        <label className="flex items-center gap-2 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="rounded border-slate-300 text-[#2648E7] accent-[#2648E7] size-4"
          />
          <span className="text-xs font-bold text-slate-800">{enabled ? 'Enabled' : 'Paused'}</span>
        </label>
      </div>

      <div>
        <label className="text-xs font-bold text-slate-700 block mb-1">
          Additional Excluded Test / Demo Emails (Comma-Separated)
        </label>
        <input
          type="text"
          value={excludedInput}
          onChange={(e) => setExcludedInput(e.target.value)}
          placeholder="e.g. demo@company.com, test@company.com"
          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-[#2648E7] outline-none"
        />
        <p className="text-[10px] text-slate-400 mt-1">
          System always excludes <span className="font-mono">admin@gmail.com</span> automatically across all transactional &amp; weekly emails.
        </p>
      </div>

      {data?.preview && (
        <div className="border border-slate-200 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="w-full px-4 py-2.5 bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <span>Live Verified Weekly Digest Metrics ({data.preview.weekLabel})</span>
            <span className="text-[#2648E7]">{showPreview ? 'Hide' : 'Preview Numbers'}</span>
          </button>

          {showPreview && (
            <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white border-t border-slate-100">
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">Active Projects</p>
                <p className="font-black text-slate-900 text-sm">{data.preview.projects.activeCount}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">Weekly Expenses</p>
                <p className="font-black text-slate-900 text-sm">
                  ₹{data.preview.finance.weeklyExpenseTotal.toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">Outstanding Dues</p>
                <p className="font-black text-amber-700 text-sm">
                  ₹{data.preview.finance.outstandingPaymentsAmount.toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">Milestones Completed</p>
                <p className="font-black text-emerald-700 text-sm">
                  {data.preview.milestones.completedInWeekCount} / {data.preview.milestones.pendingCount} pending
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {data?.logs && data.logs.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Clock size={11} /> Recent Weekly Delivery History
          </p>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
            {data.logs.slice(0, 5).map((log) => (
              <div key={log.id} className="px-3 py-2 flex items-center justify-between gap-2 bg-white">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800 truncate">{log.subject}</p>
                  <p className="text-[10px] text-slate-500">
                    To: {log.recipient_email} · {new Date(log.sent_at || log.created_at).toLocaleString('en-IN')}
                    {log.error_message ? ` · ${log.error_message}` : ''}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    log.status === 'SENT'
                      ? 'bg-emerald-50 text-emerald-700'
                      : log.status === 'EXCLUDED'
                      ? 'bg-slate-100 text-slate-600'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {log.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
