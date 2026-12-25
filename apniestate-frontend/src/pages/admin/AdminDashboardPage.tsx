import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  adminPanelApi,
  type AdminAuditEntry,
  type AdminBuilder,
  type AdminOverviewStats,
  type AdminUser,
  type ManageUserTrialPayload,
} from '@/api/adminPanel';
import {
  LogOut,
  Download,
  CheckCircle,
  XCircle,
  CalendarPlus,
  Search,
  X,
  Trash2,
  Users,
  Building2,
  ChevronDown,
  ChevronUp,
  History,
  UserX,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import Logo from '@/components/shared/Logo';
import '@/styles/admin-panel.css';

type MainView = 'BUILDERS' | 'USERS';
type BuilderFilter = 'ALL' | 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'DISABLED';
type UserFilter = 'ALL' | 'BUILDERS' | 'TEAM' | 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'DISABLED';

const formatIst = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Not set';

const formatRole = (role?: string | null) => {
  if (!role) return 'User';
  if (role === 'SITE_SUPERVISOR') return 'Site Supervisor / Engineer';
  return role
    .split('_')
    .map((p) => p.charAt(0) + p.slice(1).toLowerCase())
    .join(' ');
};

const getDisplayRoles = (u: AdminUser) => {
  const roles = u.company_roles?.length ? u.company_roles : [u.role || 'USER'];
  return Array.from(new Set(roles)).map(formatRole).join(', ');
};

const getPlanSummary = (u: AdminUser) => {
  const sub = u.latest_subscription;
  if (!sub) return { label: 'No plan yet', exp: '-' };
  if (sub.is_demo || u.is_demo) return { label: 'Demo', exp: 'Ongoing demo' };
  if (sub.type === 'PAID') {
    return {
      label: `₹${sub.amount ?? 0}`,
      exp: `Exp: ${new Date(sub.expires_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}`,
    };
  }
  return {
    label: `Trial${sub.days_remaining ? ` (${sub.days_remaining}d left)` : ''}`,
    exp: `Exp: ${new Date(sub.expires_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}`,
  };
};

const getStatusBadge = (status: string, isDemo?: boolean) => {
  if (isDemo) return <span className="admin-status paid">Demo Active</span>;
  switch (status) {
    case 'ACTIVE':
      return <span className="admin-status paid">Paid Active</span>;
    case 'TRIAL_ACTIVE':
      return <span className="admin-status trial-active">Trial Active</span>;
    case 'PENDING_TRIAL':
      return <span className="admin-status pending">Pending Trial</span>;
    case 'EXPIRING_SOON':
      return <span className="admin-status expiring">Expiring Soon</span>;
    case 'EXPIRED':
    case 'TRIAL_EXPIRED':
      return <span className="admin-status expired">Expired</span>;
    default:
      return <span className="admin-status none">None</span>;
  }
};

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [view, setView] = useState<MainView>('BUILDERS');
  const [builders, setBuilders] = useState<AdminBuilder[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [stats, setStats] = useState<AdminOverviewStats>({
    total_users: 0,
    total_builders: 0,
    total_team_accounts: 0,
    paid_active: 0,
    trial_active: 0,
    pending_trials: 0,
    expired: 0,
    deactivated: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusBanner, setStatusBanner] = useState('');

  // Filtering & expansion
  const [builderFilter, setBuilderFilter] = useState<BuilderFilter>('ALL');
  const [userFilter, setUserFilter] = useState<UserFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedBuilders, setExpandedBuilders] = useState<Record<string, boolean>>({});

  // Trial modal
  const [trialModalUser, setTrialModalUser] = useState<AdminUser | null>(null);
  const [customDays, setCustomDays] = useState('15');
  const [customDate, setCustomDate] = useState('');
  const [trialReason, setTrialReason] = useState('Extended trial access per builder request');
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialError, setTrialError] = useState('');

  // Terminate (permanent delete) modal
  const [deleteTarget, setDeleteTarget] = useState<(AdminUser & { account_count?: number }) | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteTeam, setDeleteTeam] = useState(true);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Deactivate / Reactivate modal
  const [statusTarget, setStatusTarget] = useState<AdminUser | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState('');

  // Audit history modal
  const [historyTarget, setHistoryTarget] = useState<AdminUser | null>(null);
  const [historyItems, setHistoryItems] = useState<AdminAuditEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  useEffect(() => {
    if (!localStorage.getItem('admin_panel_token')) {
      navigate('/apni-admin/login', { replace: true });
      return;
    }
    void fetchOverview();
  }, [navigate]);

  const handleLogout = () => {
    localStorage.removeItem('admin_panel_token');
    navigate('/apni-admin/login', { replace: true });
  };

  const handleAuthError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('Unauthorized') || msg.includes('token')) {
      handleLogout();
      return true;
    }
    return false;
  };

  const fetchOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminPanelApi.getOverview();
      if (res.success && res.data) {
        setBuilders(res.data.builders);
        setUsers(res.data.users);
        setStats(res.data.stats);
      }
    } catch (err: any) {
      if (handleAuthError(err)) return;
      setError(err.message || 'Failed to load admin dashboard');
    } finally {
      setLoading(false);
    }
  };

  const handleExportCSV = async () => {
    try {
      await adminPanelApi.exportCsv();
    } catch (err: any) {
      if (handleAuthError(err)) return;
      alert(err.message || 'Failed to export CSV');
    }
  };

  const decide = async (id: string, name: string, approve: boolean) => {
    const reason = prompt(approve ? `Reason for approving trial for ${name}` : `Reason for rejecting trial for ${name}`)?.trim();
    if (!reason) return;
    try {
      if (approve) await adminPanelApi.approveTrial(id, reason);
      else await adminPanelApi.rejectTrial(id, reason);
      setStatusBanner(approve ? `Trial approved for ${name}.` : `Trial rejected for ${name}.`);
      await fetchOverview();
    } catch (err) {
      if (handleAuthError(err)) return;
      alert(err instanceof Error ? err.message : 'Unable to save decision.');
    }
  };

  const openTrialModal = (user: AdminUser) => {
    setTrialModalUser(user);
    setCustomDays('15');
    setCustomDate('');
    setTrialReason(
      user.subscription_status === 'NONE'
        ? 'Trial granted by platform admin'
        : 'Extended trial access per builder request'
    );
    setTrialError('');
  };

  const submitUserTrial = async (payload: Omit<ManageUserTrialPayload, 'reason' | 'request_id'>) => {
    if (!trialModalUser) return;
    const reason = trialReason.trim();
    if (reason.length < 3) {
      setTrialError('Please enter a reason of at least 3 characters.');
      return;
    }

    setTrialBusy(true);
    setTrialError('');
    try {
      const res = await adminPanelApi.manageUserTrial(trialModalUser.id, {
        ...payload,
        reason,
        request_id: crypto.randomUUID(),
      });
      const expiryStr = res.data?.expiry ? formatIst(res.data.expiry) : 'updated';
      setStatusBanner(
        payload.action === 'TERMINATE'
          ? `Trial ended for ${trialModalUser.name}.`
          : `Trial updated for ${trialModalUser.name} (Expires: ${expiryStr}).`
      );
      setTrialModalUser(null);
      await fetchOverview();
    } catch (err: any) {
      if (handleAuthError(err)) return;
      setTrialError(err?.message || 'Unable to update user trial.');
    } finally {
      setTrialBusy(false);
    }
  };

  const openDeleteModal = (target: AdminUser & { account_count?: number }) => {
    const matchedBuilder = builders.find((b) => b.id === target.id);
    const count = target.account_count ?? matchedBuilder?.account_count ?? 0;
    setDeleteTarget({ ...target, account_count: count });
    setDeleteReason('Account terminated by platform admin');
    setDeleteConfirmText('');
    setDeleteTeam(Boolean(target.is_builder && count > 0));
    setDeleteError('');
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    if (deleteReason.trim().length < 3) {
      setDeleteError('Enter a reason of at least 3 characters.');
      return;
    }
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Type DELETE to confirm permanent termination.');
      return;
    }

    setDeleteBusy(true);
    setDeleteError('');
    try {
      const res = await adminPanelApi.terminateUser(deleteTarget.id, {
        reason: deleteReason.trim(),
        request_id: crypto.randomUUID(),
        confirm: 'DELETE',
        delete_team: Boolean(deleteTarget.is_builder && deleteTeam),
      });
      const count = res.data?.deleted_users ?? 1;
      setStatusBanner(
        count > 1
          ? `Terminated and permanently deleted ${deleteTarget.name} and ${count - 1} account(s) under them.`
          : `Terminated and permanently deleted ${deleteTarget.name}.`
      );
      setDeleteTarget(null);
      await fetchOverview();
    } catch (err: any) {
      if (handleAuthError(err)) return;
      setDeleteError(err?.message || 'Unable to delete account.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const openStatusModal = (target: AdminUser) => {
    setStatusTarget(target);
    setStatusReason(target.is_active === false ? 'Account reactivated by admin' : 'Account temporarily disabled by admin');
    setStatusError('');
  };

  const submitStatusToggle = async () => {
    if (!statusTarget) return;
    if (statusReason.trim().length < 3) {
      setStatusError('Enter a reason of at least 3 characters.');
      return;
    }
    const nextActive = statusTarget.is_active === false;
    setStatusBusy(true);
    setStatusError('');
    try {
      await adminPanelApi.toggleUserStatus(statusTarget.id, {
        active: nextActive,
        reason: statusReason.trim(),
        request_id: crypto.randomUUID(),
      });
      setStatusBanner(`${statusTarget.name} ${nextActive ? 'reactivated' : 'deactivated'}.`);
      setStatusTarget(null);
      await fetchOverview();
    } catch (err: any) {
      if (handleAuthError(err)) return;
      setStatusError(err?.message || 'Unable to update account status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const openHistoryModal = async (target: AdminUser) => {
    setHistoryTarget(target);
    setHistoryItems([]);
    setHistoryError('');
    setHistoryLoading(true);
    try {
      const res = await adminPanelApi.getUserHistory(target.id, target.company_id);
      setHistoryItems(res.data?.items || []);
    } catch (err: any) {
      if (handleAuthError(err)) return;
      setHistoryError(err?.message || 'Unable to load history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const toggleBuilderExpand = (builderId: string) => {
    setExpandedBuilders((prev) => ({ ...prev, [builderId]: !prev[builderId] }));
  };

  const q = searchQuery.trim().toLowerCase();

  const filteredBuilders = useMemo(() => {
    return builders.filter((b) => {
      if (builderFilter === 'PENDING' && b.subscription_status !== 'PENDING_TRIAL') return false;
      if (builderFilter === 'ACTIVE' && !['ACTIVE', 'TRIAL_ACTIVE', 'EXPIRING_SOON'].includes(b.subscription_status)) return false;
      if (builderFilter === 'EXPIRED' && !['EXPIRED', 'TRIAL_EXPIRED'].includes(b.subscription_status)) return false;
      if (builderFilter === 'DISABLED' && b.is_active !== false) return false;
      if (!q) return true;
      const builderMatch = [b.name, b.email, b.username, b.phone, b.city, b.state, b.company_name]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
      if (builderMatch) return true;
      return b.accounts.some((a) =>
        [a.name, a.email, a.username, a.phone, a.role].filter(Boolean).some((v) => v!.toLowerCase().includes(q))
      );
    });
  }, [builders, builderFilter, q]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (userFilter === 'BUILDERS' && !u.is_builder) return false;
      if (userFilter === 'TEAM' && u.is_builder) return false;
      if (userFilter === 'PENDING' && u.subscription_status !== 'PENDING_TRIAL') return false;
      if (userFilter === 'ACTIVE' && !['ACTIVE', 'TRIAL_ACTIVE', 'EXPIRING_SOON'].includes(u.subscription_status)) return false;
      if (userFilter === 'EXPIRED' && !['EXPIRED', 'TRIAL_EXPIRED'].includes(u.subscription_status)) return false;
      if (userFilter === 'DISABLED' && u.is_active !== false) return false;
      if (!q) return true;
      return [
        u.name,
        u.email,
        u.username,
        u.phone,
        u.city,
        u.state,
        u.role,
        u.owner_builder_name,
        u.owner_builder_email,
        u.company_name,
      ]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
  }, [users, userFilter, q]);

  const parsedCustomDays = Number.parseInt(customDays, 10);
  const customDaysValid = Number.isInteger(parsedCustomDays) && parsedCustomDays >= 1 && parsedCustomDays <= 365;

  const isPaidOrDemo = (u: AdminUser) => Boolean(u.is_demo || u.latest_subscription?.is_demo || u.is_paid_active);

  return (
    <div className="admin-dashboard">
      <div className="admin-topbar">
        <div className="admin-title">
          <Logo size="sm" />
          <h1>Admin Dashboard</h1>
          <span className="confidential">Confidential</span>
        </div>
        <div className="admin-topbar-actions">
          <button className="admin-btn csv" onClick={handleExportCSV}>
            <Download size={14} />
            Export CSV
          </button>
          <button className="admin-btn danger" onClick={handleLogout}>
            <LogOut size={14} />
            Logout
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="mx-4 md:mx-8 mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">
          <span>{statusBanner}</span>
          <button type="button" onClick={() => setStatusBanner('')} className="text-emerald-300/80 hover:text-emerald-200" aria-label="Dismiss notice">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Summary Stats */}
      <div className="admin-stats admin-stats-6">
        <div
          className={`admin-stat-card total cursor-pointer ${view === 'USERS' && userFilter === 'ALL' ? 'ring-2 ring-blue-500/60' : ''}`}
          onClick={() => { setView('USERS'); setUserFilter('ALL'); }}
          role="button"
          tabIndex={0}
        >
          <div className="stat-label">All Users</div>
          <div className="stat-value">{stats.total_users}</div>
        </div>
        <div
          className={`admin-stat-card paid cursor-pointer ${view === 'BUILDERS' && builderFilter === 'ALL' ? 'ring-2 ring-emerald-500/60' : ''}`}
          onClick={() => { setView('BUILDERS'); setBuilderFilter('ALL'); }}
          role="button"
          tabIndex={0}
        >
          <div className="stat-label">Builders</div>
          <div className="stat-value">{stats.total_builders}</div>
        </div>
        <div
          className={`admin-stat-card total cursor-pointer ${view === 'USERS' && userFilter === 'TEAM' ? 'ring-2 ring-sky-400/60' : ''}`}
          onClick={() => { setView('USERS'); setUserFilter('TEAM'); }}
          role="button"
          tabIndex={0}
        >
          <div className="stat-label">Team Accounts</div>
          <div className="stat-value">{stats.total_team_accounts}</div>
        </div>
        <div
          className="admin-stat-card paid cursor-pointer"
          onClick={() => { setView('BUILDERS'); setBuilderFilter('ACTIVE'); }}
          role="button"
          tabIndex={0}
        >
          <div className="stat-label">Paid Active</div>
          <div className="stat-value">{stats.paid_active}</div>
        </div>
        <div
          className="admin-stat-card trial cursor-pointer"
          onClick={() => { setView('BUILDERS'); setBuilderFilter('ACTIVE'); }}
          role="button"
          tabIndex={0}
        >
          <div className="stat-label">Trial Active</div>
          <div className="stat-value">{stats.trial_active}</div>
        </div>
        <div
          className="admin-stat-card pending cursor-pointer"
          onClick={() => { setView('BUILDERS'); setBuilderFilter('PENDING'); }}
          role="button"
          tabIndex={0}
        >
          <div className="stat-label">Pending Trials</div>
          <div className="stat-value">{stats.pending_trials}</div>
        </div>
      </div>

      {/* Primary View Switcher + Unified Search */}
      <div className="mx-4 md:mx-8 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-white/10 bg-[#121212] p-1">
          <button
            type="button"
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
              view === 'BUILDERS' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'
            }`}
            onClick={() => setView('BUILDERS')}
          >
            <Building2 size={15} />
            Builders ({stats.total_builders})
          </button>
          <button
            type="button"
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
              view === 'USERS' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'
            }`}
            onClick={() => setView('USERS')}
          >
            <Users size={15} />
            All Users ({stats.total_users})
          </button>
        </div>

        <div className="relative w-full sm:w-80">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            aria-label="Search users or builders"
            placeholder={view === 'BUILDERS' ? 'Search builder, email, phone, or team member...' : 'Search any user, role, builder, email...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-zinc-900 py-2.5 pl-9 pr-8 text-sm text-white placeholder:text-zinc-500 focus:border-blue-500/60 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Sub-filters */}
      {view === 'BUILDERS' ? (
        <div className="admin-filters">
          {(
            [
              ['ALL', `All Builders (${stats.total_builders})`],
              ['PENDING', `Pending Trials (${stats.pending_trials})`],
              ['ACTIVE', 'Active / Trial'],
              ['EXPIRED', `Expired (${stats.expired})`],
              ['DISABLED', 'Disabled'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              className={`admin-filter-btn ${builderFilter === key ? 'active' : ''}`}
              onClick={() => setBuilderFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <div className="admin-filters">
          {(
            [
              ['ALL', `All (${stats.total_users})`],
              ['BUILDERS', `Builders (${stats.total_builders})`],
              ['TEAM', `Team / Staff (${stats.total_team_accounts})`],
              ['PENDING', `Pending Trials (${stats.pending_trials})`],
              ['ACTIVE', 'Active / Trial'],
              ['EXPIRED', 'Expired'],
              ['DISABLED', `Disabled (${stats.deactivated})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              className={`admin-filter-btn ${userFilter === key ? 'active' : ''}`}
              onClick={() => setUserFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="admin-empty">Loading accounts...</div>
      ) : error ? (
        <div className="admin-empty" style={{ color: '#f87171' }}>{error}</div>
      ) : view === 'BUILDERS' ? (
        <div className="mx-4 md:mx-8 pb-10 space-y-3">
          {filteredBuilders.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#111] admin-empty">
              <p>No builders match this filter.</p>
            </div>
          ) : (
            filteredBuilders.map((builder) => {
              const isExpanded = Boolean(expandedBuilders[builder.id]) || (q.length > 0 && builder.accounts.some((a) =>
                [a.name, a.email, a.username, a.phone, a.role].filter(Boolean).some((v) => v!.toLowerCase().includes(q))
              ));
              const plan = getPlanSummary(builder);
              const demo = Boolean(builder.is_demo || builder.latest_subscription?.is_demo);
              return (
                <article key={builder.id} className="rounded-2xl border border-white/10 bg-[#111] overflow-hidden">
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-white break-words">{builder.name}</h3>
                        {getStatusBadge(builder.subscription_status, demo)}
                        {builder.is_active === false && (
                          <span className="admin-status expired">Disabled</span>
                        )}
                      </div>
                      <div className="text-xs text-zinc-400 break-words">
                        {builder.email || builder.username || 'No email'}
                        {builder.phone ? ` • ${builder.phone}` : ''}
                        {builder.city || builder.state ? ` • ${[builder.city, builder.state].filter(Boolean).join(', ')}` : ''}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-300 pt-0.5">
                        <span><strong>{plan.label}</strong> <span className="text-zinc-500">({plan.exp})</span></span>
                        <span className="text-sky-300 font-semibold">{builder.account_count} account{builder.account_count === 1 ? '' : 's'} under builder</span>
                        <span className="text-zinc-500">{builder.project_count ?? 0} project{(builder.project_count ?? 0) === 1 ? '' : 's'}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="admin-action-btn subtle"
                        aria-expanded={isExpanded}
                        onClick={() => toggleBuilderExpand(builder.id)}
                      >
                        <Users size={13} style={{ display: 'inline', marginRight: 5, verticalAlign: 'middle' }} />
                        Accounts ({builder.account_count})
                        {isExpanded ? (
                          <ChevronUp size={13} style={{ display: 'inline', marginLeft: 4, verticalAlign: 'middle' }} />
                        ) : (
                          <ChevronDown size={13} style={{ display: 'inline', marginLeft: 4, verticalAlign: 'middle' }} />
                        )}
                      </button>

                      {builder.subscription_status === 'PENDING_TRIAL' && (
                        <>
                          <button className="admin-action-btn approve" onClick={() => decide(builder.id, builder.name, true)}>
                            <CheckCircle size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                            Approve
                          </button>
                          <button className="admin-action-btn reject" style={{ marginLeft: 0 }} onClick={() => decide(builder.id, builder.name, false)}>
                            <XCircle size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                            Reject
                          </button>
                        </>
                      )}

                      {!isPaidOrDemo(builder) && (
                        <button className="admin-action-btn extend" onClick={() => openTrialModal(builder)}>
                          <CalendarPlus size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                          {builder.subscription_status === 'NONE' ? 'Grant Trial' : 'Extend Trial'}
                        </button>
                      )}

                      <button className="admin-action-btn subtle" onClick={() => void openHistoryModal(builder)}>
                        <History size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                        History
                      </button>

                      <button className="admin-action-btn subtle" onClick={() => openStatusModal(builder)}>
                        {builder.is_active === false ? (
                          <>
                            <UserCheck size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                            Enable
                          </>
                        ) : (
                          <>
                            <UserX size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                            Disable
                          </>
                        )}
                      </button>

                      <button
                        className="admin-action-btn delete"
                        disabled={demo}
                        title={demo ? 'Demo accounts cannot be deleted' : 'Permanently delete builder account'}
                        onClick={() => openDeleteModal(builder)}
                      >
                        <Trash2 size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                        Terminate
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-white/10 bg-black/30 p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                          Accounts Created Under {builder.name} ({builder.account_count})
                        </h4>
                        <span className="text-[11px] text-zinc-500">
                          Joined {new Date(builder.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </span>
                      </div>

                      {builder.accounts.length === 0 ? (
                        <p className="text-xs text-zinc-500 py-2">No team or staff accounts created under this builder yet.</p>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0f0f0f]">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-white/[0.03] text-zinc-400 uppercase tracking-wider text-[10px]">
                              <tr>
                                <th className="px-3 py-2.5">Name / Contact</th>
                                <th className="px-3 py-2.5">Role</th>
                                <th className="px-3 py-2.5">Account</th>
                                <th className="px-3 py-2.5">Joined</th>
                                <th className="px-3 py-2.5 text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.05]">
                              {builder.accounts.map((acc) => (
                                <tr key={acc.id} className="hover:bg-white/[0.02]">
                                  <td className="px-3 py-2.5">
                                    <div className="font-semibold text-white">{acc.name}</div>
                                    <div className="text-zinc-400">
                                      {acc.email || acc.username || 'No email'}
                                      {acc.phone ? ` • ${acc.phone}` : ''}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 text-zinc-300">{getDisplayRoles(acc)}</td>
                                  <td className="px-3 py-2.5">
                                    {acc.is_active === false ? (
                                      <span className="admin-status expired">Disabled</span>
                                    ) : (
                                      <span className="admin-status trial-active">Active</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5 text-zinc-400 whitespace-nowrap">
                                    {new Date(acc.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <div className="flex justify-end flex-wrap gap-1.5">
                                      <button className="admin-action-btn subtle" onClick={() => openStatusModal(acc)}>
                                        {acc.is_active === false ? 'Enable' : 'Disable'}
                                      </button>
                                      <button className="admin-action-btn delete" onClick={() => openDeleteModal(acc)}>
                                        <Trash2 size={12} style={{ display: 'inline', marginRight: 3, verticalAlign: 'middle' }} />
                                        Terminate
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      ) : (
        <div className="admin-table-wrapper">
          {filteredUsers.length === 0 ? (
            <div className="admin-empty">
              <p>No users found for this filter.</p>
            </div>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>User Details</th>
                  <th>Role</th>
                  <th>Under Builder</th>
                  <th>Status</th>
                  <th>Plan / Expiry</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user) => {
                  const plan = getPlanSummary(user);
                  const demo = Boolean(user.is_demo || user.latest_subscription?.is_demo);
                  return (
                    <tr key={user.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#fff', marginBottom: 2 }}>
                          {user.name}
                          {user.is_active === false && (
                            <span className="ml-2 inline-block rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                              Disabled
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                          {user.email || user.username || 'No email'}
                          <br />
                          {user.phone || 'No phone'}
                        </div>
                      </td>
                      <td>{getDisplayRoles(user)}</td>
                      <td>
                        {user.is_builder ? (
                          <span className="text-sky-300 font-semibold">Owner (Builder)</span>
                        ) : user.owner_builder_name ? (
                          <>
                            <div style={{ color: '#fff' }}>{user.owner_builder_name}</div>
                            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>{user.owner_builder_email || ''}</div>
                          </>
                        ) : (
                          <span style={{ color: 'rgba(255,255,255,0.35)' }}>Unassigned</span>
                        )}
                      </td>
                      <td>{getStatusBadge(user.subscription_status, demo)}</td>
                      <td>
                        <div style={{ color: '#fff' }}>{plan.label}</div>
                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{plan.exp}</div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                          {user.is_builder && user.subscription_status === 'PENDING_TRIAL' && (
                            <>
                              <button className="admin-action-btn approve" onClick={() => decide(user.id, user.name, true)}>
                                Approve
                              </button>
                              <button className="admin-action-btn reject" style={{ marginLeft: 0 }} onClick={() => decide(user.id, user.name, false)}>
                                Reject
                              </button>
                            </>
                          )}
                          {user.is_builder && !isPaidOrDemo(user) && (
                            <button className="admin-action-btn extend" onClick={() => openTrialModal(user)}>
                              {user.subscription_status === 'NONE' ? 'Grant Trial' : 'Extend Trial'}
                            </button>
                          )}
                          <button className="admin-action-btn subtle" onClick={() => void openHistoryModal(user)}>
                            History
                          </button>
                          <button className="admin-action-btn subtle" onClick={() => openStatusModal(user)}>
                            {user.is_active === false ? 'Enable' : 'Disable'}
                          </button>
                          <button
                            className="admin-action-btn delete"
                            disabled={demo && Boolean(user.is_builder)}
                            title={demo && user.is_builder ? 'Demo accounts cannot be deleted' : 'Permanently delete user account'}
                            onClick={() => openDeleteModal(user)}
                          >
                            <Trash2 size={12} style={{ display: 'inline', marginRight: 3, verticalAlign: 'middle' }} />
                            Terminate
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Extend / Grant Trial Modal */}
      {trialModalUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => !trialBusy && setTrialModalUser(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Manage user trial"
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#121212] p-5 md:p-6 text-zinc-200 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-white truncate">
                  {trialModalUser.subscription_status === 'NONE' ? 'Grant Trial' : 'Extend Trial'} — {trialModalUser.name}
                </h2>
                <p className="text-xs text-zinc-400 break-words">
                  {trialModalUser.email || trialModalUser.phone || 'No email'}
                </p>
              </div>
              <button
                type="button"
                disabled={trialBusy}
                onClick={() => setTrialModalUser(null)}
                aria-label="Close trial modal"
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-900/70 p-3 text-xs">
              <div>
                <span className="text-zinc-400">Status: </span>
                <strong className="text-white">{trialModalUser.subscription_status.replace(/_/g, ' ')}</strong>
              </div>
              <div>
                <span className="text-zinc-400">Expiry (IST): </span>
                <strong className="text-white">{formatIst(trialModalUser.latest_subscription?.expires_at)}</strong>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Reason (audit log)
              </label>
              <input
                type="text"
                maxLength={400}
                disabled={trialBusy}
                value={trialReason}
                onChange={(e) => setTrialReason(e.target.value)}
                placeholder="Reason for granting or extending trial"
                className="w-full rounded-lg border border-white/20 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Extended trial access per builder request',
                  'Onboarding support grace period',
                  'Extended evaluation period',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={trialBusy}
                    onClick={() => setTrialReason(preset)}
                    className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/10"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {trialModalUser.subscription_status === 'TRIAL_ACTIVE'
                  ? 'Add Days to Current Expiry'
                  : 'Start / Extend Trial from Today'}
              </div>
              <div className="flex flex-wrap gap-2">
                {[7, 15, 30, 60].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={trialBusy}
                    onClick={() =>
                      submitUserTrial({
                        action: trialModalUser.subscription_status === 'NONE' ? 'GRANT' : 'EXTEND',
                        days: d,
                      })
                    }
                    className="admin-btn"
                  >
                    +{d} Days
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="number"
                  min={1}
                  max={365}
                  disabled={trialBusy}
                  aria-label="Days to extend"
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  className="w-28 rounded-lg border border-white/20 bg-zinc-900 px-3 py-2 text-sm text-white"
                  placeholder="Days"
                />
                <button
                  type="button"
                  disabled={trialBusy || !customDaysValid}
                  onClick={() =>
                    submitUserTrial({
                      action: trialModalUser.subscription_status === 'NONE' ? 'GRANT' : 'EXTEND',
                      days: parsedCustomDays,
                    })
                  }
                  className="admin-btn csv"
                >
                  Apply {customDaysValid ? `+${parsedCustomDays}` : ''} Days
                </button>
              </div>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Or Set Exact Expiry Date (IST)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  disabled={trialBusy}
                  aria-label="Set exact expiry date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="rounded-lg border border-white/20 bg-zinc-900 px-3 py-2 text-sm text-white [color-scheme:dark]"
                />
                <button
                  type="button"
                  disabled={trialBusy || !customDate}
                  onClick={() => submitUserTrial({ action: 'SET_EXPIRY', date: customDate })}
                  className="admin-btn"
                >
                  Set Expiry Date
                </button>
                {['TRIAL_ACTIVE', 'EXPIRING_SOON', 'PENDING_TRIAL'].includes(trialModalUser.subscription_status) && (
                  <button
                    type="button"
                    disabled={trialBusy}
                    onClick={() => {
                      if (confirm(`End active trial immediately for ${trialModalUser.name}?`)) {
                        void submitUserTrial({ action: 'TERMINATE' });
                      }
                    }}
                    className="admin-btn danger ml-auto"
                  >
                    End Trial Now
                  </button>
                )}
              </div>
            </div>

            {trialError && (
              <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {trialError}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Terminate (Permanent Delete) Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => !deleteBusy && setDeleteTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Terminate and delete account"
            className="w-full max-w-lg rounded-2xl border border-rose-500/30 bg-[#121212] p-5 md:p-6 text-zinc-200 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-rose-400">
                <AlertTriangle size={20} />
                <h2 className="text-lg font-bold text-white">Terminate & Delete Account</h2>
              </div>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
                aria-label="Close delete modal"
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-200 space-y-1">
              <p className="font-semibold">
                Permanently deleting <strong>{deleteTarget.name}</strong> ({deleteTarget.email || deleteTarget.username || 'No email'}) — {getDisplayRoles(deleteTarget)}.
              </p>
              <p>This permanently deletes the account from the database and cannot be undone.</p>
              {deleteTarget.is_paid_active && (
                <p className="font-bold text-rose-300 pt-1">WARNING: This builder currently has an ACTIVE PAID subscription.</p>
              )}
            </div>

            {deleteTarget.is_builder && (deleteTarget.account_count ?? 0) > 0 && (
              <label className="flex items-start gap-2.5 rounded-xl border border-white/15 bg-zinc-900 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteTeam}
                  disabled={deleteBusy}
                  onChange={(e) => setDeleteTeam(e.target.checked)}
                  className="mt-0.5 accent-rose-500"
                />
                <span>
                  <strong className="text-white">Also delete all {deleteTarget.account_count} team account(s) & workspace data created under this builder.</strong>
                  <span className="block text-zinc-400 mt-0.5">
                    Shared multi-workspace accounts will only be unlinked and kept safe.
                  </span>
                </span>
              </label>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Reason (audit log)
              </label>
              <input
                type="text"
                maxLength={400}
                disabled={deleteBusy}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                className="w-full rounded-lg border border-white/20 bg-zinc-900 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Type <strong className="text-rose-400">DELETE</strong> to confirm
              </label>
              <input
                type="text"
                disabled={deleteBusy}
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full rounded-lg border border-rose-500/30 bg-zinc-900 px-3 py-2 text-sm text-white uppercase"
              />
            </div>

            {deleteError && (
              <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {deleteError}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button type="button" className="admin-btn" disabled={deleteBusy} onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="admin-btn danger"
                disabled={deleteBusy || deleteConfirmText.trim().toUpperCase() !== 'DELETE' || deleteReason.trim().length < 3}
                onClick={() => void submitDelete()}
              >
                <Trash2 size={14} />
                {deleteBusy ? 'Deleting...' : 'Terminate & Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Enable / Disable Account Modal */}
      {statusTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => !statusBusy && setStatusTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Update account status"
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121212] p-5 text-zinc-200 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold text-white">
                {statusTarget.is_active === false ? 'Enable Account' : 'Disable Account'} — {statusTarget.name}
              </h2>
              <button type="button" disabled={statusBusy} onClick={() => setStatusTarget(null)} className="text-zinc-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              {statusTarget.is_active === false
                ? 'Reactivating allows this user to log in again.'
                : 'Disabling immediately revokes active sessions without deleting data.'}
            </p>
            <input
              type="text"
              maxLength={400}
              disabled={statusBusy}
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="Reason for change"
              className="w-full rounded-lg border border-white/20 bg-zinc-900 px-3 py-2 text-sm text-white"
            />
            {statusError && <p role="alert" className="text-xs text-rose-300">{statusError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="admin-btn" disabled={statusBusy} onClick={() => setStatusTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={statusTarget.is_active === false ? 'admin-btn csv' : 'admin-btn danger'}
                disabled={statusBusy || statusReason.trim().length < 3}
                onClick={() => void submitStatusToggle()}
              >
                {statusBusy ? 'Saving...' : statusTarget.is_active === false ? 'Enable Account' : 'Disable Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Audit History Modal */}
      {historyTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setHistoryTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Account audit history"
            className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#121212] p-5 text-zinc-200 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-lg font-bold text-white">History — {historyTarget.name}</h2>
                <p className="text-xs text-zinc-400">{historyTarget.email || historyTarget.username || ''}</p>
              </div>
              <button type="button" onClick={() => setHistoryTarget(null)} className="text-zinc-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            {historyLoading ? (
              <p className="text-xs text-zinc-400">Loading history...</p>
            ) : historyError ? (
              <p className="text-xs text-rose-300">{historyError}</p>
            ) : historyItems.length === 0 ? (
              <p className="text-xs text-zinc-400">No recorded admin actions yet.</p>
            ) : (
              <div className="space-y-3">
                {historyItems.map((row) => (
                  <div key={row.id} className="rounded-xl border border-white/10 bg-zinc-900/60 p-3 text-xs space-y-1">
                    <div className="flex flex-wrap justify-between gap-2 text-zinc-300 font-semibold">
                      <span>{row.action.replace(/_/g, ' ')}</span>
                      <span className="text-zinc-500">{formatIst(row.created_at)}</span>
                    </div>
                    <div className="text-zinc-400">
                      By {row.actor} • {row.previous_status || 'NONE'} → {row.new_status || 'N/A'}
                    </div>
                    {row.new_expiry && (
                      <div className="text-sky-300">
                        Expiry: {row.previous_expiry ? `${formatIst(row.previous_expiry)} → ` : ''}
                        {formatIst(row.new_expiry)}
                      </div>
                    )}
                    <p className="text-zinc-200">{row.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
