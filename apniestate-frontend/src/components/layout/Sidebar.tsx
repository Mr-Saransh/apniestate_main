import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useProject } from '@/context/ProjectContext';
import { useAppMode } from '@/context/AppModeContext';
import { getUserCrmRole, isHrOnlyUser } from '@/config/crm-permissions';
import { formatRoleLabel } from '@/utils/roleLabels';
import Logo from '@/components/shared/Logo';
import {
  LayoutDashboard, Building2, ShoppingCart, Wallet, Users,
  BarChart2, FileSpreadsheet, Package, ClipboardList, Archive,
  Truck, BookOpen, FolderOpen, FileBarChart, Bell, Settings, X,
  LogOut, UserCheck, GitCommit, Clock, IndianRupee, Calendar,
  Sparkles, Layers, Lock, Shield, Handshake, Briefcase, Receipt, ListTodo,
  ChevronDown, ChevronRight, MessageSquareWarning
} from "lucide-react";
import { canViewCriticalFinance } from '@/utils/rbac';
import { useTranslation } from 'react-i18next';
import { type CompanyEntitlements } from '@/api/subscription';
import { apiClient } from '@/api/client';

type NavSubItem = { id: string; label: string; icon: React.ElementType };
type NavItem = {
  id: string;
  label: string;
  icon: React.ElementType;
  badge?: number;
  hideOnMobile?: boolean;
  children?: NavSubItem[];
};
type NavGroup = { label: string; items: NavItem[]; hideOnMobile?: boolean };

export default function Sidebar({ onClose }: { onClose?: () => void }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { activeProject } = useProject();
  const { mode, setMode } = useAppMode();
  const location = useLocation();
  const navigate = useNavigate();
  const [entitlements, setEntitlements] = React.useState<CompanyEntitlements | null>(null);

  const [unreadCount, setUnreadCount] = React.useState(0);
  const [openReportCount, setOpenReportCount] = React.useState(0);

  React.useEffect(() => {
    apiClient.get<CompanyEntitlements>('/subscription/entitlements', { ttl: 60000 })
      .then(res => {
        if (res.success && res.data) {
          setEntitlements(res.data);
        }
      })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    apiClient.get<any>('/notifications?unread=true', { ttl: 45000 })
      .then(res => {
        if (res.data?.unread_count !== undefined) {
          setUnreadCount(res.data.unread_count);
        }
      })
      .catch(() => {});

    apiClient.get<any>('/employee-reports', { ttl: 45000 })
      .then(res => {
        if (res.data?.open_count !== undefined) {
          setOpenReportCount(res.data.open_count);
        }
      })
      .catch(() => {});
  }, []);

  const isHrmPath = location.pathname === '/crm' && (location.search.includes('tab=hrm') || location.search.includes('tab=hrm-'));
  const [hrmExpanded, setHrmExpanded] = React.useState(true);

  React.useEffect(() => {
    if (isHrmPath) {
      setHrmExpanded(true);
    }
  }, [isHrmPath]);

  const initials = user?.name ? user.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : 'AS';
  const role = user?.role || 'BUILDER';
  const crmRole = getUserCrmRole(user);
  const companyRoles = user?.company_roles || [role];
  const isBuilder = role === 'BUILDER' || role === 'ADMIN' || crmRole === 'BUILDER';
  const canSeeFinance = canViewCriticalFinance(user);
  const isHrOnly = isHrOnlyUser(user);
  const hasErp = companyRoles.some(r => ['BUILDER', 'ADMIN', 'SITE_SUPERVISOR', 'ACCOUNTANT', 'INVENTORY_MANAGER', 'PROJECT_MANAGER', 'WORKER'].includes(r));
  const hasCrm = Boolean(crmRole) || companyRoles.some(r => ['CRM_MANAGER', 'TELECALLER', 'SALES_EXECUTIVE'].includes(r));
  const canSwitchMode = !isHrOnly && (isBuilder || user?.can_switch_mode || (hasErp && hasCrm));

  // ─── ERP Navigation Groups ─────────────────────────────────
  const erpNavGroups: NavGroup[] = [
    {
      label: "", items: [
        { id: "/dashboard", label: t('sidebar.dashboard', 'Dashboard'), icon: LayoutDashboard, hideOnMobile: true },
        { id: "/projects", label: t('sidebar.projects', 'Projects'), icon: Building2 },
        { id: "/documents", label: t('sidebar.documents', 'Documents'), icon: FolderOpen },
      ]
    },
    {
      label: "Daily Work", hideOnMobile: true, items: [
        { id: "/sub-contractors", label: "Sub Contractors", icon: Briefcase },
        { id: "/purchase", label: t('sidebar.procurement', 'Procurement'), icon: ShoppingCart },
        { id: "/finance", label: canSeeFinance ? t('sidebar.finance', 'Finance') : 'Daily Finance', icon: Wallet },
        { id: "/operations", label: t('sidebar.operations', 'Operations'), icon: Users },
        { id: "/progress", label: t('sidebar.progress', 'Progress'), icon: BarChart2 },
        { id: "/project-intelligence", label: "Intelligence", icon: Sparkles },
      ]
    },
    {
      label: "More", items: [
        { id: "/dpr", label: "DPR", icon: BookOpen },
        { id: "/users", label: "Users", icon: Users },
        { id: "/reports", label: "Reports", icon: FileBarChart },
        { id: "/milestone-report", label: "Milestone Prog. Report", icon: FileBarChart },
      ]
    },
    {
      label: "Account", items: [
        {
          id: "/employee-reports",
          label: isBuilder ? "Employee Reports" : "Report to Builder",
          icon: MessageSquareWarning,
          badge: isBuilder && openReportCount > 0 ? openReportCount : undefined,
        },
        { id: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount > 0 ? unreadCount : undefined },
        { id: "/settings", label: "Settings", icon: Settings },
      ]
    }
  ];

  // ─── CRM Navigation Groups by Role ─────────────────────────
  const telecallerCrmNavGroups: NavGroup[] = [
    {
      label: "My Sales Workspace", items: [
        { id: "/crm?tab=overview", label: "Overview", icon: LayoutDashboard },
        { id: "/crm?tab=leads", label: "My Leads", icon: Users },
        { id: "/crm?tab=customers", label: "Customers", icon: IndianRupee },
        { id: "/crm?tab=followups", label: "Follow-ups", icon: Clock },
        { id: "/crm?tab=activities", label: "Site Visits", icon: Calendar },
      ]
    },
    {
      label: "Account", items: [
        { id: "/employee-reports", label: "Report to Builder", icon: MessageSquareWarning },
        { id: "/profile", label: "Profile", icon: UserCheck },
        { id: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount > 0 ? unreadCount : undefined },
      ]
    }
  ];

  const managerCrmNavGroups: NavGroup[] = [
    {
      label: "CRM", items: [
        { id: "/crm?tab=overview", label: "Overview", icon: LayoutDashboard },
        { id: "/crm?tab=leads", label: "Leads", icon: Users },
        { id: "/crm?tab=pipeline", label: "Pipeline", icon: GitCommit },
        { id: "/crm?tab=followups", label: "Follow-ups", icon: Clock },
        { id: "/crm?tab=customers", label: "Customers & Deals", icon: IndianRupee },
        { id: "/crm?tab=activities", label: "Site Visits & Activities", icon: Calendar },
        { id: "/crm?tab=properties", label: "Properties", icon: Building2 },
        { id: "/crm?tab=channel-partners", label: "Channel Partners", icon: Handshake },
        { id: "/crm?tab=team", label: "Team", icon: Users },
        { id: "/crm?tab=hrm", label: "HRM", icon: UserCheck },
        { id: "/crm?tab=reports", label: "Reports", icon: FileBarChart },
      ]
    },
    {
      label: "Account", items: [
        { id: "/employee-reports", label: "Report to Builder", icon: MessageSquareWarning },
        { id: "/profile", label: "Profile", icon: UserCheck },
        { id: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount > 0 ? unreadCount : undefined },
      ]
    }
  ];

  const builderCrmNavGroups: NavGroup[] = [
    {
      label: "CRM", items: [
        { id: "/crm?tab=overview", label: "Overview", icon: LayoutDashboard },
        { id: "/crm?tab=leads", label: "Leads", icon: Users },
        { id: "/crm?tab=pipeline", label: "Pipeline", icon: GitCommit },
        { id: "/crm?tab=followups", label: "Follow-ups", icon: Clock },
        { id: "/crm?tab=customers", label: "Customers & Deals", icon: IndianRupee },
        { id: "/crm?tab=activities", label: "Site Visits & Activities", icon: Calendar },
        { id: "/crm?tab=properties", label: "Properties", icon: Building2 },
        { id: "/crm?tab=channel-partners", label: "Channel Partners", icon: Handshake },
        { id: "/crm?tab=team", label: "Team", icon: Users },
        { id: "/crm?tab=hrm", label: "HRM", icon: UserCheck },
        { id: "/crm?tab=reports", label: "Reports", icon: FileBarChart },
        { id: "/crm?tab=settings", label: "Settings", icon: Settings },
      ]
    },
    {
      label: "Account", items: [
        {
          id: "/employee-reports",
          label: "Employee Reports",
          icon: MessageSquareWarning,
          badge: openReportCount > 0 ? openReportCount : undefined,
        },
        { id: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount > 0 ? unreadCount : undefined },
      ]
    }
  ];

  const hrNavGroups: NavGroup[] = [
    {
      label: "HRM", items: [
        { id: "/crm?tab=hrm-employees", label: "Employees", icon: Users },
        { id: "/crm?tab=hrm-attendance", label: "Attendance", icon: Clock },
        { id: "/crm?tab=hrm-leave", label: "Leave Requests", icon: Calendar },
        { id: "/crm?tab=hrm-salary", label: "Salary & Payroll", icon: IndianRupee },
      ]
    },
    {
      label: "Account", items: [
        { id: "/employee-reports", label: "Report to Builder", icon: MessageSquareWarning },
        { id: "/profile", label: "Profile", icon: UserCheck },
        { id: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount > 0 ? unreadCount : undefined },
      ]
    }
  ];

  let selectedCrmGroups = builderCrmNavGroups;
  if (isHrOnly) {
    selectedCrmGroups = hrNavGroups;
  } else if (crmRole === 'TELECALLER') {
    selectedCrmGroups = telecallerCrmNavGroups;
  } else if (crmRole === 'CRM_MANAGER') {
    selectedCrmGroups = managerCrmNavGroups;
  }

  const subContractorNavGroups: NavGroup[] = [
    {
      label: "Sub Contractor Portal", items: [
        { id: "/subcontractor/dashboard", label: "Dashboard", icon: LayoutDashboard },
        { id: "/subcontractor/expenses", label: "Expenses", icon: Receipt },
        { id: "/subcontractor/tasks", label: "Tasks", icon: ListTodo },
        { id: "/employee-reports", label: "Report to Builder", icon: MessageSquareWarning },
      ]
    }
  ];

  let activeNavGroups = mode === 'CRM' ? selectedCrmGroups : erpNavGroups;
  if (role === 'SUB_CONTRACTOR') {
    activeNavGroups = subContractorNavGroups;
  } else if (isHrOnly) {
    activeNavGroups = hrNavGroups;
  }

  const filteredGroups = role === 'SUB_CONTRACTOR'
    ? subContractorNavGroups
    : isHrOnly
    ? hrNavGroups
    : activeNavGroups.map(group => {
        let items = group.items;
        if (mode === 'ERP') {
          if (role === 'ACCOUNTANT') {
            const allowed = ['/dashboard', '/finance', '/purchase', '/operations', '/reports', '/boq', '/purchase-orders', '/inventory', '/vendors', '/documents', '/employee-reports', '/notifications', '/settings'];
            items = items.filter(item => allowed.includes(item.id));
          } else if (role === 'PROJECT_MANAGER') {
            const allowed = ['/dashboard', '/projects', '/progress', '/purchase', '/finance', '/operations', '/boq', '/material-requests', '/purchase-orders', '/inventory', '/vendors', '/dpr', '/documents', '/reports', '/milestone-report', '/employee-reports', '/notifications', '/settings'];
            items = items.filter(item => allowed.includes(item.id));
          } else if (role === 'SITE_SUPERVISOR') {
            items = items.filter(item => item.id !== '/reports' && item.id !== '/milestone-report');
          } else if (role === 'INVENTORY_MANAGER') {
            const allowed = ['/dashboard', '/projects', '/purchase', '/documents', '/employee-reports', '/notifications', '/settings'];
            items = items.filter(item => allowed.includes(item.id));
          }
          if (role !== 'BUILDER' && role !== 'ADMIN') {
            items = items.filter(item => item.id !== '/users' && item.id !== '/sub-contractors');
          }
        }
        return { ...group, items };
      }).filter(group => group.items.length > 0);

  return (
    <div className="flex flex-col h-full bg-[#2648E7] text-white border-r border-[#2648E7] overflow-hidden">
      {/* Logo / Brand Header */}
      <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <Logo size="md" variant="light" />
        </div>
        {onClose && (
          <button onClick={onClose} className="lg:hidden p-1.5 rounded-lg hover:bg-white/10 ml-2 shrink-0">
            <X className="w-4 h-4 text-white" />
          </button>
        )}
      </div>

      {/* Mode Switcher Pill (ERP <-> CRM) — VISIBLE TO BUILDER OR DUAL-ROLE (ERP+CRM) USERS */}
      {canSwitchMode && (
        <div className="px-3 py-2.5 border-b border-white/10 bg-black/10 shrink-0">
          <div data-tour="sidebar-mode-switcher" className="flex bg-black/25 p-1 rounded-xl relative">
            <button
              type="button"
              onClick={() => setMode('ERP')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ${
                mode === 'ERP'
                  ? 'bg-white text-[#2648E7] shadow-md scale-100'
                  : 'text-white/70 hover:text-white hover:bg-white/5'
              }`}
            >
              <Layers size={13} />
              <span>ERP</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('CRM')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ${
                mode === 'CRM'
                  ? 'bg-[#FCC300] text-[#0D1117] shadow-md scale-100'
                  : 'text-white/70 hover:text-white hover:bg-white/5'
              }`}
            >
              <Sparkles size={13} />
              <span>CRM</span>
              {entitlements && !entitlements.has_crm && (
                <Lock size={11} className="text-amber-300 ml-0.5 shrink-0" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Single-role CRM mode header badge */}
      {!canSwitchMode && mode === 'CRM' && (
        <div className="px-4 py-2.5 border-b border-white/10 bg-black/10 shrink-0 flex items-center gap-2">
          <div className="size-6 rounded-lg bg-[#FCC300] flex items-center justify-center text-[#0D1117]">
            <Sparkles size={13} />
          </div>
          <div>
            <p className="text-[10px] text-white/60 uppercase font-black tracking-wider">Workspace</p>
            <p className="text-xs font-extrabold text-white leading-tight">
              {isHrOnly ? 'HR Portal (HRM)' : crmRole === 'CRM_MANAGER' ? 'CRM Manager Portal' : 'Telecaller CRM'}
            </p>
          </div>
        </div>
      )}

      {/* Active Project Banner (in ERP mode) */}
      {mode === 'ERP' && activeProject && (
        <div className="px-4 py-2 border-b border-white/10 bg-black/10 shrink-0">
          <p className="text-[10px] text-white/70 uppercase tracking-wider font-bold">Active Project</p>
          <p className="text-sm font-bold text-white truncate leading-tight mt-0.5">{activeProject.name}</p>
        </div>
      )}

      {/* Nav items */}
      <div className="flex-1 overflow-y-auto py-3 space-y-0.5 custom-scrollbar">
        {filteredGroups.map((group, idx) => (
          <React.Fragment key={idx}>
            {group.label && (
              <div className={`pt-3 pb-1 px-4 ${group.hideOnMobile ? 'hidden lg:block' : ''}`}>
                <p className="text-[10px] font-bold text-white/50 uppercase tracking-widest">{group.label}</p>
              </div>
            )}
            {group.items.map(item => {
              const pathWithSearch = location.pathname + location.search;
              let targetPath = item.id;
              if (['/boq', '/material-requests', '/purchase-orders', '/inventory', '/vendors', '/materials'].includes(item.id)) {
                targetPath = `/purchase?tab=${item.id.replace('/', '')}`;
                if (item.id === '/material-requests') targetPath = '/purchase?tab=requests';
                if (item.id === '/purchase-orders') targetPath = '/purchase?tab=orders';
              }
              if (['/cashbook', '/expenses', '/invoices', '/payments', '/budgets'].includes(item.id)) {
                targetPath = `/finance?tab=${item.id.replace('/', '')}`;
              }
              if (['/timeline', '/milestones', '/calendar'].includes(item.id)) {
                targetPath = `/progress?tab=${item.id.replace('/', '')}`;
              }
              if (['/attendance', '/equipment', '/sites', '/contractors', '/workers'].includes(item.id)) {
                targetPath = `/operations?tab=${item.id.replace('/', '')}`;
              }

              // CRM tab active logic
              let isActive = false;
              if (item.id.startsWith('/crm')) {
                const activeTabParam = new URLSearchParams(location.search).get('tab') || 'overview';
                const itemTabParam = new URLSearchParams(item.id.split('?')[1] || '').get('tab') || 'overview';
                if (item.id === '/crm?tab=overview') {
                  isActive = location.pathname === '/crm' && activeTabParam === 'overview';
                } else if (item.id === '/crm?tab=hrm') {
                  isActive = location.pathname === '/crm' && (activeTabParam === 'hrm' || activeTabParam.startsWith('hrm-'));
                } else if (item.id === '/crm?tab=hrm-employees') {
                  isActive = location.pathname === '/crm' && (activeTabParam === 'hrm' || activeTabParam === 'hrm-employees');
                } else {
                  isActive = location.pathname === '/crm' && activeTabParam === itemTabParam;
                }
              } else {
                isActive = pathWithSearch === targetPath || (item.id === '/dashboard' && location.pathname === '/');
              }

              if (item.children && item.children.length > 0) {
                const isAnyChildActive = item.children.some((child) => {
                  if (child.id.startsWith('/crm')) {
                    const childTab = new URLSearchParams(child.id.split('?')[1] || '').get('tab');
                    return (
                      location.pathname === '/crm' &&
                      (location.search === `?tab=${childTab}` ||
                        location.search.includes(`tab=${childTab}`) ||
                        location.search.includes(`subtab=${childTab?.replace('hrm-', '')}`))
                    );
                  }
                  return pathWithSearch === child.id;
                });

                return (
                  <div key={item.id} className={`px-2 ${item.hideOnMobile || group.hideOnMobile ? 'hidden lg:block' : ''}`}>
                    <button
                      type="button"
                      onClick={() => setHrmExpanded((prev) => !prev)}
                      className={`w-full group flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 cursor-pointer ${
                        isAnyChildActive
                          ? "bg-white/10 text-[#FCC300] font-bold shadow-inner"
                          : "text-white/70 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <item.icon
                          size={16}
                          className={`transition-transform duration-200 ${
                            isAnyChildActive
                              ? "text-[#FCC300] opacity-100 scale-110"
                              : "opacity-80 group-hover:opacity-100 group-hover:scale-110"
                          }`}
                        />
                        <span className="group-hover:translate-x-0.5 transition-transform duration-200">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {hrmExpanded ? (
                          <ChevronDown size={14} className="text-white/70" />
                        ) : (
                          <ChevronRight size={14} className="text-white/70" />
                        )}
                      </div>
                    </button>

                    {/* Children sub-items */}
                    {hrmExpanded && (
                      <div className="mt-1 mb-1.5 ml-4 pl-3 border-l border-white/20 space-y-0.5">
                        {item.children.map((child) => {
                          const childTab = new URLSearchParams(child.id.split('?')[1] || '').get('tab');
                          const isChildActive =
                            location.pathname === '/crm' &&
                            (location.search === `?tab=${childTab}` ||
                              location.search.includes(`tab=${childTab}`) ||
                              location.search.includes(`subtab=${childTab?.replace('hrm-', '')}`));
                          const ChildIcon = child.icon;

                          return (
                            <NavLink
                              key={child.id}
                              to={child.id}
                              onClick={() => onClose && onClose()}
                              className={`group flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs transition-all duration-150 ${
                                isChildActive
                                  ? "bg-white/20 text-[#FCC300] font-bold shadow-xs"
                                  : "text-white/70 hover:bg-white/10 hover:text-white font-medium"
                              }`}
                            >
                              <ChildIcon
                                size={13}
                                className={isChildActive ? "text-[#FCC300]" : "opacity-70 group-hover:opacity-100"}
                              />
                              <span>{child.label}</span>
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div key={item.id} className={`px-2 ${item.hideOnMobile || group.hideOnMobile ? 'hidden lg:block' : ''}`}>
                  <NavLink
                    to={item.id}
                    onClick={() => onClose && onClose()}
                    className={`group flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
                      isActive 
                        ? "bg-white/10 text-[#FCC300] font-bold shadow-inner" 
                        : "text-white/70 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <item.icon size={16} className={`transition-transform duration-200 ${isActive ? "text-[#FCC300] opacity-100 scale-110" : "opacity-80 group-hover:opacity-100 group-hover:scale-110"}`} />
                      <span className="group-hover:translate-x-0.5 transition-transform duration-200">{item.label}</span>
                    </div>
                    {item.badge ? (
                      <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center group-hover:scale-105 transition-transform duration-200">
                        {item.badge}
                      </span>
                    ) : null}
                  </NavLink>
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>

      {/* Bottom Profile & Logout */}
      <div className="px-4 py-4 border-t border-white/10 shrink-0">
        <div className="flex items-center gap-3">
          <div className="size-9 rounded-full bg-[#FCC300] flex items-center justify-center text-[#0D1117] font-bold text-sm shrink-0">
            {initials}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-white truncate leading-tight">{user?.name || 'Aditya Sharma'}</p>
            <p className="text-[10px] text-white/60 truncate leading-tight">
              {formatRoleLabel(user?.role || 'BUILDER', crmRole)}
            </p>
          </div>
          <button onClick={logout} className="text-white/50 hover:text-white transition-colors p-1" title="Logout">
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
