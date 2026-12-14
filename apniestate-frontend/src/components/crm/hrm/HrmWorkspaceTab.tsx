import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Users,
  Clock,
  CalendarDays,
  IndianRupee,
  RefreshCw,
  Briefcase,
  ShieldCheck,
  Settings,
} from 'lucide-react';
import { hrmApi, type HrmStats } from '@/api/hrm';
import HrmSummaryCards from './HrmSummaryCards';
import HrmEmployeesSection from './HrmEmployeesSection';
import HrmAttendanceSection from './HrmAttendanceSection';
import HrmLeaveSection from './HrmLeaveSection';
import HrmSalarySection from './HrmSalarySection';
import HrmSettingsSection from './HrmSettingsSection';

export type HrmSection = 'employees' | 'attendance' | 'leave' | 'salary' | 'settings';

interface HrmWorkspaceTabProps {
  initialSection?: HrmSection;
}

export default function HrmWorkspaceTab({ initialSection }: HrmWorkspaceTabProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawSubtab = (searchParams.get('subtab') || initialSection || 'employees') as HrmSection;

  const [activeSection, setActiveSection] = useState<HrmSection>(
    ['employees', 'attendance', 'leave', 'salary', 'settings'].includes(rawSubtab) ? rawSubtab : 'employees'
  );

  const [stats, setStats] = useState<HrmStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);

  // Sync state if searchParams change
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const subtabParam = searchParams.get('subtab');

    if (tabParam === 'hrm-employees') setActiveSection('employees');
    else if (tabParam === 'hrm-attendance') setActiveSection('attendance');
    else if (tabParam === 'hrm-leave') setActiveSection('leave');
    else if (tabParam === 'hrm-salary') setActiveSection('salary');
    else if (tabParam === 'hrm-settings') setActiveSection('settings');
    else if (subtabParam && ['employees', 'attendance', 'leave', 'salary', 'settings'].includes(subtabParam)) {
      setActiveSection(subtabParam as HrmSection);
    }
  }, [searchParams]);

  const fetchStats = async () => {
    try {
      setLoadingStats(true);
      const res = await hrmApi.getStats();
      if (res.data) {
        setStats(res.data);
      }
    } catch (err) {
      console.error('Failed to load HRM stats:', err);
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const handleSectionChange = (section: HrmSection) => {
    setActiveSection(section);
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set('tab', `hrm-${section}`);
      p.set('subtab', section);
      return p;
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Workspace Header matching Apni Estate theme */}
      <div className="p-5 rounded-3xl bg-gradient-to-br from-white via-blue-50/20 to-indigo-50/20 border border-slate-200/80 shadow-md shadow-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#2648E7] text-white flex items-center justify-center shadow-md shadow-[#2648E7]/30 shrink-0">
            <Briefcase size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                className="text-lg font-black text-slate-900 tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Human Resource Management (HRM)
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#2648E7]/10 text-[#2648E7] flex items-center gap-1">
                <ShieldCheck size={11} />
                Builder Workspace
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Manage corporate & site staff, track daily attendance, approve leave requests, and process monthly salaries
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-center">
          <button
            onClick={fetchStats}
            title="Refresh HRM Dashboard"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 shadow-xs transition-all active:scale-95"
          >
            <RefreshCw size={13} className={loadingStats ? 'animate-spin' : ''} />
            <span>Refresh Stats</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <HrmSummaryCards stats={stats} loading={loadingStats} />

      {/* HRM Navigation Switcher (4 Sections) */}
      <div className="bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
        {[
          {
            id: 'employees' as const,
            label: 'Employees',
            icon: Users,
            badge: stats?.activeEmployees !== undefined ? `${stats.activeEmployees}` : undefined,
            isAlert: false,
          },
          {
            id: 'attendance' as const,
            label: 'Attendance',
            icon: Clock,
            badge: stats?.presentToday !== undefined ? `${stats.presentToday} Present` : undefined,
            isAlert: false,
          },
          {
            id: 'leave' as const,
            label: 'Leave',
            icon: CalendarDays,
            badge: stats?.pendingLeaves ? `${stats.pendingLeaves} Pending` : undefined,
            isAlert: Boolean(stats?.pendingLeaves && stats.pendingLeaves > 0),
          },
          {
            id: 'salary' as const,
            label: 'Salary',
            icon: IndianRupee,
            badge: stats?.pendingSalariesCount ? `${stats.pendingSalariesCount} Pending` : undefined,
            isAlert: false,
          },
          {
            id: 'settings' as const,
            label: 'Settings',
            icon: Settings,
            badge: undefined,
            isAlert: false,
          },
        ].map((tab) => {
          const isActive = activeSection === tab.id;
          const Icon = tab.icon;

          return (
            <button
              key={tab.id}
              onClick={() => handleSectionChange(tab.id as HrmSection)}
              className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-xl text-xs font-bold transition-all ${
                isActive
                  ? 'bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] text-white shadow-md shadow-[#2648E7]/20 scale-100'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon size={15} className={isActive ? 'text-white' : 'text-slate-400'} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    isActive
                      ? 'bg-white/25 text-white'
                      : tab.isAlert
                      ? 'bg-amber-100 text-amber-800 font-extrabold'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Section Content */}
      <div className="pt-1">
        {activeSection === 'employees' && <HrmEmployeesSection />}
        {activeSection === 'attendance' && <HrmAttendanceSection />}
        {activeSection === 'leave' && <HrmLeaveSection />}
        {activeSection === 'salary' && <HrmSalarySection />}
        {activeSection === 'settings' && <HrmSettingsSection />}
      </div>
    </div>
  );
}
