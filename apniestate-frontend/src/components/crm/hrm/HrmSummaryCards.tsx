import React from 'react';
import { Users, UserCheck, CalendarDays, IndianRupee } from 'lucide-react';
import type { HrmStats } from '@/api/hrm';

interface HrmSummaryCardsProps {
  stats: HrmStats | null;
  loading?: boolean;
}

export default function HrmSummaryCards({ stats, loading }: HrmSummaryCardsProps) {
  if (loading && !stats) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 bg-white/70 animate-pulse rounded-2xl border border-slate-200/80 shadow-xs" />
        ))}
      </div>
    );
  }

  const activeEmployees = stats?.activeEmployees ?? 0;
  const presentToday = stats?.presentToday ?? 0;
  const pendingLeaves = stats?.pendingLeaves ?? 0;
  const pendingSalariesCount = stats?.pendingSalariesCount ?? 0;
  const pendingSalariesAmount = stats?.pendingSalariesAmount ?? 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      {/* 1. Active Employees */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col justify-between hover:border-blue-200 transition-colors">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-500">Active Employees</span>
          <div className="size-8 rounded-xl bg-blue-50 text-[#2648E7] flex items-center justify-center shrink-0">
            <Users size={16} />
          </div>
        </div>
        <div className="mt-2.5">
          <p className="text-2xl font-black text-slate-900 tracking-tight leading-tight">
            {activeEmployees}
          </p>
          <p className="text-[11px] text-slate-400 font-medium mt-0.5">Staff on company payroll</p>
        </div>
      </div>

      {/* 2. Present Today */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col justify-between hover:border-emerald-200 transition-colors">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-500">Present Today</span>
          <div className="size-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <UserCheck size={16} />
          </div>
        </div>
        <div className="mt-2.5">
          <p className="text-2xl font-black text-slate-900 tracking-tight leading-tight">
            {presentToday}
          </p>
          <p className="text-[11px] text-slate-400 font-medium mt-0.5">Marked present today</p>
        </div>
      </div>

      {/* 3. Pending Leave Requests */}
      <div className={`p-4 rounded-2xl bg-white border ${pendingLeaves > 0 ? 'border-amber-300 ring-1 ring-amber-100' : 'border-slate-200/80'} shadow-sm flex flex-col justify-between transition-colors`}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-500">Pending Leaves</span>
          <div className={`size-8 rounded-xl ${pendingLeaves > 0 ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-400'} flex items-center justify-center shrink-0`}>
            <CalendarDays size={16} />
          </div>
        </div>
        <div className="mt-2.5">
          <div className="flex items-baseline gap-1.5">
            <p className={`text-2xl font-black ${pendingLeaves > 0 ? 'text-amber-600' : 'text-slate-900'} tracking-tight leading-tight`}>
              {pendingLeaves}
            </p>
            {pendingLeaves > 0 && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-md">
                Action Req.
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 font-medium mt-0.5">
            {pendingLeaves === 1 ? '1 request awaiting review' : `${pendingLeaves} requests awaiting review`}
          </p>
        </div>
      </div>

      {/* 4. Pending Salaries */}
      <div className={`p-4 rounded-2xl bg-white border ${pendingSalariesCount > 0 ? 'border-indigo-300 ring-1 ring-indigo-100' : 'border-slate-200/80'} shadow-sm flex flex-col justify-between transition-colors`}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-500">Pending Salaries</span>
          <div className="size-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <IndianRupee size={16} />
          </div>
        </div>
        <div className="mt-2.5">
          <p className="text-2xl font-black text-slate-900 tracking-tight leading-tight">
            ₹{pendingSalariesAmount.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-400 font-medium mt-0.5">
            {pendingSalariesCount} pending payout{pendingSalariesCount === 1 ? '' : 's'}
          </p>
        </div>
      </div>
    </div>
  );
}
