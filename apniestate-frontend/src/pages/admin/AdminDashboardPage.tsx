import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminPanelApi, type AdminUser, type ManageUserTrialPayload } from '@/api/adminPanel';
import { LogOut, Download, CheckCircle, XCircle, CalendarPlus, Search, X } from 'lucide-react';
import TrialManager from "./TrialManager";
import Logo from '@/components/shared/Logo';
import '@/styles/admin-panel.css';

type FilterTab = 'ALL' | 'PENDING' | 'ACTIVE' | 'EXPIRED';

const formatIst = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Not set';

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [revision, changed] = useState(0);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusBanner, setStatusBanner] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [userSearch, setUserSearch] = useState('');

  // Per-user trial extension modal state
  const [trialModalUser, setTrialModalUser] = useState<AdminUser | null>(null);
  const [customDays, setCustomDays] = useState('15');
  const [customDate, setCustomDate] = useState('');
  const [trialReason, setTrialReason] = useState('Extended trial access per builder request');
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialError, setTrialError] = useState('');

  useEffect(() => {
    // Check auth
    if (!localStorage.getItem('admin_panel_token')) {
      navigate('/apni-admin/login', { replace: true });
      return;
    }
    fetchUsers();
  }, [navigate]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await adminPanelApi.getUsers();
      if (res.success && res.data) {
        setUsers(res.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load users');
      if (err.message?.includes('Unauthorized') || err.message?.includes('token')) {
        handleLogout();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('admin_panel_token');
    navigate('/apni-admin/login', { replace: true });
  };

  const handleExportCSV = async () => {
    try {
      await adminPanelApi.exportCsv();
    } catch (err: any) {
      alert(err.message || 'Failed to export CSV');
    }
  };

  const decide = async (id: string, approve: boolean) => {
    const reason = prompt(approve ? "Reason for approving this trial" : "Reason for rejecting this trial")?.trim();
    if (!reason) return;
    try {
      if (approve) await adminPanelApi.approveTrial(id, reason);
      else await adminPanelApi.rejectTrial(id, reason);
      setStatusBanner(approve ? 'Trial approved.' : 'Trial rejected.');
      changed((n) => n + 1);
      await fetchUsers();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Unable to save the decision.");
    }
  };

  const openTrialModal = (user: AdminUser) => {
    setTrialModalUser(user);
    setCustomDays('15');
    setCustomDate('');
    setTrialReason(
      user.subscription_status === 'NONE'
        ? 'Trial granted by platform admin'
        : 'Trial extended per builder request'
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
          ? `Trial terminated for ${trialModalUser.name}.`
          : `Trial updated for ${trialModalUser.name} (Expires: ${expiryStr}).`
      );
      setTrialModalUser(null);
      changed((n) => n + 1);
      await fetchUsers();
    } catch (err: any) {
      if (err?.message?.includes('Unauthorized') || err?.message?.includes('token')) {
        handleLogout();
        return;
      }
      setTrialError(err?.message || 'Unable to update user trial.');
    } finally {
      setTrialBusy(false);
    }
  };

  const isPaidActive = (u: AdminUser) =>
    ['ACTIVE', 'EXPIRING_SOON'].includes(u.subscription_status) &&
    (u.latest_subscription?.type === 'PAID' ||
      !!u.latest_subscription?.payment_id ||
      (u.latest_subscription?.amount ?? 0) > 0);

  // Stats
  const stats = {
    total: users.length,
    paid: users.filter((u) => u.subscription_status === 'ACTIVE').length,
    trial: users.filter((u) => u.subscription_status === 'TRIAL_ACTIVE').length,
    pending: users.filter((u) => u.subscription_status === 'PENDING_TRIAL').length,
  };

  // Filter + Search
  const q = userSearch.trim().toLowerCase();
  const filteredUsers = users.filter((u) => {
    if (activeTab === 'PENDING' && u.subscription_status !== 'PENDING_TRIAL') return false;
    if (activeTab === 'ACTIVE' && !['ACTIVE', 'TRIAL_ACTIVE', 'EXPIRING_SOON'].includes(u.subscription_status)) return false;
    if (activeTab === 'EXPIRED' && !['EXPIRED', 'TRIAL_EXPIRED'].includes(u.subscription_status)) return false;
    if (!q) return true;
    return [u.name, u.email, u.phone, u.company_name, u.city, u.state]
      .filter(Boolean)
      .some((field) => field!.toLowerCase().includes(q));
  });

  const getStatusBadge = (status: string, isDemo?: boolean) => {
    if (isDemo) return <span className="admin-status paid">Demo Active</span>;
    switch (status) {
      case 'ACTIVE': return <span className="admin-status paid">Paid Active</span>;
      case 'TRIAL_ACTIVE': return <span className="admin-status trial-active">Trial Active</span>;
      case 'PENDING_TRIAL': return <span className="admin-status pending">Pending Trial</span>;
      case 'EXPIRING_SOON': return <span className="admin-status expiring">Expiring Soon</span>;
      case 'EXPIRED':
      case 'TRIAL_EXPIRED': return <span className="admin-status expired">Expired</span>;
      default: return <span className="admin-status none">None</span>;
    }
  };

  const parsedCustomDays = Number.parseInt(customDays, 10);
  const customDaysValid = Number.isInteger(parsedCustomDays) && parsedCustomDays >= 1 && parsedCustomDays <= 365;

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

      <TrialManager revision={revision} onChange={fetchUsers}/>
      <div className="admin-stats">
        <div
          className={`admin-stat-card total cursor-pointer transition-all hover:scale-[1.02] ${activeTab === 'ALL' ? 'ring-2 ring-primary ring-offset-2' : ''}`}
          onClick={() => setActiveTab('ALL')}
          role="button"
          tabIndex={0}
          title="Filter by all users"
        >
          <div className="stat-label">Total Users</div>
          <div className="stat-value">{stats.total}</div>
        </div>
        <div
          className={`admin-stat-card paid cursor-pointer transition-all hover:scale-[1.02] ${activeTab === 'ACTIVE' ? 'ring-2 ring-emerald-500 ring-offset-2' : ''}`}
          onClick={() => setActiveTab('ACTIVE')}
          role="button"
          tabIndex={0}
          title="Filter by active users"
        >
          <div className="stat-label">Paid Active</div>
          <div className="stat-value">{stats.paid}</div>
        </div>
        <div
          className={`admin-stat-card trial cursor-pointer transition-all hover:scale-[1.02] ${activeTab === 'ACTIVE' ? 'ring-2 ring-blue-500 ring-offset-2' : ''}`}
          onClick={() => setActiveTab('ACTIVE')}
          role="button"
          tabIndex={0}
          title="Filter by trial active users"
        >
          <div className="stat-label">Trial Active</div>
          <div className="stat-value">{stats.trial}</div>
        </div>
        <div
          className={`admin-stat-card pending cursor-pointer transition-all hover:scale-[1.02] ${activeTab === 'PENDING' ? 'ring-2 ring-amber-500 ring-offset-2' : ''}`}
          onClick={() => setActiveTab('PENDING')}
          role="button"
          tabIndex={0}
          title="Filter by pending approval"
        >
          <div className="stat-label">Pending Approval</div>
          <div className="stat-value">{stats.pending}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-8 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button 
            className={`admin-filter-btn ${activeTab === 'ALL' ? 'active' : ''}`}
            onClick={() => setActiveTab('ALL')}
          >
            All Users ({stats.total})
          </button>
          <button 
            className={`admin-filter-btn ${activeTab === 'PENDING' ? 'active' : ''}`}
            onClick={() => setActiveTab('PENDING')}
          >
            Pending Trials ({stats.pending})
          </button>
          <button 
            className={`admin-filter-btn ${activeTab === 'ACTIVE' ? 'active' : ''}`}
            onClick={() => setActiveTab('ACTIVE')}
          >
            Active Subscriptions
          </button>
          <button 
            className={`admin-filter-btn ${activeTab === 'EXPIRED' ? 'active' : ''}`}
            onClick={() => setActiveTab('EXPIRED')}
          >
            Expired
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            aria-label="Filter users"
            placeholder="Filter by user name, email, phone..."
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-zinc-900 py-2 pl-9 pr-8 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
          />
          {userSearch && (
            <button
              type="button"
              onClick={() => setUserSearch('')}
              aria-label="Clear user filter"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="admin-table-wrapper">
        {loading ? (
          <div className="admin-empty">Loading data...</div>
        ) : error ? (
          <div className="admin-empty" style={{ color: '#f87171' }}>{error}</div>
        ) : filteredUsers.length === 0 ? (
          <div className="admin-empty">
            <p>No users found for this filter.</p>
          </div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>User Details</th>
                <th>Location</th>
                <th>Status</th>
                <th>Plan Details</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((user) => {
                const sub = user.latest_subscription;
                const demo = !!sub?.is_demo;
                const paid = isPaidActive(user);
                return (
                <tr key={user.id}>
                  <td>
                    <div style={{ fontWeight: 700, color: '#fff', marginBottom: 2 }}>{user.name}</div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                      {user.email} <br/> {user.phone || 'No phone'}
                      {user.company_name ? <><br/> {user.company_name}</> : null}
                    </div>
                  </td>
                  <td>
                    {user.city || user.state ? (
                      <>
                        <div style={{ color: '#fff' }}>{user.city || '-'}</div>
                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{user.state || '-'}</div>
                      </>
                    ) : (
                      <span style={{ color: 'rgba(255,255,255,0.3)' }}>Incomplete Profile</span>
                    )}
                  </td>
                  <td>{getStatusBadge(user.subscription_status, demo)}</td>
                  <td>
                    {sub ? (
                      <>
                        <div style={{ color: '#fff' }}>
                          {demo
                            ? 'Demo'
                            : sub.type === 'PAID'
                              ? '₹' + (sub.amount ?? 0)
                              : `Trial${sub.days_remaining ? ` (${sub.days_remaining}d left)` : ''}`}
                        </div>
                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                          {demo ? 'Ongoing demo' : `Exp: ${new Date(sub.expires_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}`}
                        </div>
                      </>
                    ) : (
                      <span style={{ color: 'rgba(255,255,255,0.3)' }}>No plan yet</span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {user.subscription_status === 'PENDING_TRIAL' && (
                        <>
                          <button 
                            className="admin-action-btn approve"
                            onClick={() => decide(user.id, true)}
                          >
                            <CheckCircle size={14} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                            Approve
                          </button>
                          <button 
                            className="admin-action-btn reject"
                            style={{ marginLeft: 0 }}
                            onClick={() => decide(user.id, false)}
                          >
                            <XCircle size={14} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                            Reject
                          </button>
                        </>
                      )}
                      {!demo && !paid ? (
                        <button
                          className="admin-action-btn extend"
                          onClick={() => openTrialModal(user)}
                        >
                          <CalendarPlus size={14} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
                          {user.subscription_status === 'NONE' ? 'Grant Trial' : 'Extend Trial'}
                        </button>
                      ) : (
                        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>
                          {demo ? 'Demo' : 'Paid'}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );})}
            </tbody>
          </table>
        )}
      </div>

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
                  {trialModalUser.company_name ? ` • ${trialModalUser.company_name}` : ''}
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
                <span className="text-zinc-400">Current status: </span>
                <strong className="text-white">{trialModalUser.subscription_status.replace(/_/g, ' ')}</strong>
              </div>
              <div>
                <span className="text-zinc-400">Current expiry (IST): </span>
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
                      if (confirm(`Terminate active trial for ${trialModalUser.name}?`)) {
                        void submitUserTrial({ action: 'TERMINATE' });
                      }
                    }}
                    className="admin-btn danger ml-auto"
                  >
                    Terminate Trial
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
    </div>
  );
}
