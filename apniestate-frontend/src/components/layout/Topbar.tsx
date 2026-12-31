import React, { useState, useRef, useEffect, useMemo, Suspense } from 'react';
import { MapPin, Bell, Menu, ChevronDown, Check, Building2, Plus, Sparkles, Briefcase, HelpCircle, MessageSquareWarning } from 'lucide-react';
import { useProject } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import { useAppMode } from '@/context/AppModeContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { getUserCrmRole, isHrOnlyUser } from '@/config/crm-permissions';
import { apiClient } from '@/api/client';

const TutorialSlideshow = React.lazy(() => import('@/components/tutorial/TutorialSlideshow'));

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; bg: string; text: string; dot: string }> = {
    PLANNING: { label: "Planning", bg: "bg-white/10", text: "text-white", dot: "bg-white" },
    ACTIVE: { label: "Active", bg: "bg-emerald-500/20", text: "text-emerald-100", dot: "bg-emerald-400" },
    ON_HOLD: { label: "On Hold", bg: "bg-amber-500/20", text: "text-amber-100", dot: "bg-amber-400" },
    COMPLETED: { label: "Done", bg: "bg-white/10", text: "text-white", dot: "bg-white" },
    CANCELLED: { label: "Cancelled", bg: "bg-red-500/20", text: "text-red-100", dot: "bg-red-400" },
  };
  const s = map[status] || { label: status, bg: "bg-white/10", text: "text-white", dot: "bg-white" };
  return (
    <>
      <span
        className={`sm:hidden size-2 rounded-full shrink-0 ${s.dot}`}
        title={s.label}
        aria-label={s.label}
      />
      <span className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${s.bg} ${s.text}`}>
        <span className={`size-1.5 rounded-full ${s.dot}`} />
        {s.label}
      </span>
    </>
  );
}

export default function TopBar({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  const { projects, activeProject, activeProjectId, setActiveProjectId } = useProject();
  const { user, hasPermission } = useAuth();
  const { mode, isCrmOnly } = useAppMode();
  const navigate = useNavigate();
  const location = useLocation();
  const crmRole = getUserCrmRole(user);
  const canCreateProjects = (user?.role === 'ADMIN' || user?.role === 'BUILDER') && hasPermission('projects.create');
  const initials = user?.name ? user.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : 'AS';
  
  const [showSwitcher, setShowSwitcher] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showTutorial, setShowTutorial] = useState(false);
  const [hasLoadedTutorial, setHasLoadedTutorial] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);

  const tutorialUserContext = useMemo(
    () => ({
      userRole: user?.role,
      crmRole: (crmRole || (isHrOnlyUser(user) ? 'HR' : 'NONE')) as 'BUILDER' | 'CRM_MANAGER' | 'TELECALLER' | 'HR' | 'NONE',
      isHrOnly: isHrOnlyUser(user),
      isCrmMode: mode === 'CRM' || isCrmOnly,
    }),
    [user, crmRole, mode, isCrmOnly]
  );

  const openTutorial = () => {
    setHasLoadedTutorial(true);
    setShowTutorial(true);
  };

  // Fetch real unread notification count (cached 45s across route transitions)
  useEffect(() => {
    apiClient.get<any>('/notifications?unread=true', { ttl: 45000 })
      .then(res => {
        if (res.data?.unread_count !== undefined) {
          setUnreadCount(res.data.unread_count);
        }
      })
      .catch(() => {});
  }, [location.pathname]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (switcherRef.current && !switcherRef.current.contains(event.target as Node)) {
        setShowSwitcher(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const isCrmModeActive = mode === 'CRM' || isCrmOnly;

  return (
    <header className="shrink-0 min-h-14 lg:min-h-16 pt-[env(safe-area-inset-top,0px)] flex items-center px-3 sm:px-4 lg:px-8 gap-2 sm:gap-4 z-30 relative shadow-md transition-all" style={{ background: "linear-gradient(90deg, #2648E7 0%, #1e3bbd 100%)", color: "white" }}>
      <button
        onClick={onOpenSidebar}
        className="lg:hidden size-8 sm:size-9 rounded-xl bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center shrink-0"
        aria-label="Toggle navigation"
      >
        <Menu size={18} className="text-white" />
      </button>

      {/* Left Branding / Switcher: CRM vs ERP vs Sub Contractor */}
      <div data-tour="topbar-switcher" className="flex-1 min-w-0 relative" ref={switcherRef}>
        {user?.role === 'SUB_CONTRACTOR' ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-8 rounded-lg bg-white/15 text-white flex items-center justify-center font-black shrink-0 shadow-xs">
              <Briefcase size={16} />
            </div>
            <div className="min-w-0">
              <p className="text-sm lg:text-base font-extrabold text-white truncate leading-tight" style={{ fontFamily: "var(--font-display)" }}>
                Sub Contractor Portal
              </p>
              <p className="text-[11px] text-white/75 font-medium leading-none mt-0.5 truncate">
                Apni Estate Construction ERP
              </p>
            </div>
          </div>
        ) : isCrmModeActive ? (
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => navigate('/crm')}
              className="w-full min-w-0 flex items-center gap-2.5 hover:bg-white/10 rounded-xl px-2 sm:px-2.5 py-1.5 -ml-1 sm:-ml-2 transition-colors text-left"
              title="Return to CRM Workspace"
            >
              <div className="size-8 rounded-lg bg-[#FCC300] flex items-center justify-center text-[#0D1117] font-black shrink-0 shadow-sm">
                <Sparkles size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-sm lg:text-base font-extrabold text-white truncate leading-tight" style={{ fontFamily: "var(--font-display)" }}>
                  {crmRole === 'TELECALLER' ? 'Telecaller CRM' : crmRole === 'CRM_MANAGER' ? 'CRM Manager Portal' : 'Apni Estate CRM'}
                </p>
                <p className="text-[11px] text-white/75 font-medium leading-none mt-0.5 truncate">
                  Sales, Leads & Customer Pipeline
                </p>
              </div>
            </button>
          </div>
        ) : (
          <div className="w-full min-w-0">
            <button 
              onClick={() => setShowSwitcher(!showSwitcher)}
              className="w-full flex flex-col items-start text-left min-w-0 hover:bg-white/10 rounded-xl px-2 py-1 -ml-1 sm:-ml-2 transition-colors"
            >
              {activeProject ? (
                <div className="w-full min-w-0">
                  <div className="w-full min-w-0 flex items-center gap-1.5">
                    <p className="text-sm lg:text-base font-bold text-white truncate min-w-0" style={{ fontFamily: "var(--font-display)" }}>
                      {activeProject.name}
                    </p>
                    <ChevronDown size={15} className={`text-white/70 shrink-0 transition-transform ${showSwitcher ? 'rotate-180' : ''}`} />
                    <StatusBadge status={activeProject.status} />
                  </div>
                  {(activeProject.city || activeProject.address) && (
                    <p className="text-[11px] sm:text-xs text-white/70 flex items-center gap-1 leading-none mt-0.5 truncate">
                      <MapPin size={10} className="shrink-0" />
                      <span className="truncate">{activeProject.city || activeProject.address}</span>
                    </p>
                  )}
                </div>
              ) : (
                <div className="w-full min-w-0 flex items-center gap-1.5">
                  <p className="text-sm lg:text-base font-bold text-white truncate min-w-0" style={{ fontFamily: "var(--font-display)" }}>
                    Apni Estate
                  </p>
                  <ChevronDown size={15} className={`text-white/70 shrink-0 transition-transform ${showSwitcher ? 'rotate-180' : ''}`} />
                </div>
              )}
            </button>

            {/* Dropdown Menu (Only in ERP mode) */}
            {showSwitcher && (
              <div className="absolute top-full left-0 mt-2 w-[min(18rem,calc(100vw-2rem))] bg-white rounded-2xl shadow-xl border border-border overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200 z-50">
                <div className="p-3 border-b border-border bg-slate-50/50">
                  <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Switch Project</p>
                </div>
                <div className="max-h-64 overflow-y-auto custom-scrollbar p-2 space-y-1">
                  {projects.length === 0 ? (
                    <div className="p-4 text-center text-sm text-muted-foreground">No projects found.</div>
                  ) : (
                    projects.map(p => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setActiveProjectId(p.id);
                          setShowSwitcher(false);
                        }}
                        className={`w-full flex items-center justify-between p-3 rounded-xl transition-all ${
                          p.id === activeProjectId 
                            ? 'bg-[#2648E7]/10 text-[#2648E7]' 
                            : 'text-foreground hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className={`size-8 rounded-lg flex items-center justify-center shrink-0 ${
                            p.id === activeProjectId ? 'bg-[#2648E7] text-white' : 'bg-slate-200 text-slate-500'
                          }`}>
                            <Building2 size={14} />
                          </div>
                          <div className="text-left overflow-hidden">
                            <p className={`text-sm font-semibold truncate ${p.id === activeProjectId ? 'text-[#2648E7]' : 'text-slate-800'}`}>
                              {p.name}
                            </p>
                            <p className="text-xs text-muted-foreground truncate">
                              {p.city || 'No location set'}
                            </p>
                          </div>
                        </div>
                        {p.id === activeProjectId && <Check size={16} className="text-[#2648E7] shrink-0" />}
                      </button>
                    ))
                  )}
                </div>
                {canCreateProjects && (
                  <div className="p-2 border-t border-border">
                    <button 
                      onClick={() => { setShowSwitcher(false); navigate('/projects?create=true'); }}
                      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-sm text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <Plus size={16} /> Create New Project
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right icons */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={() => navigate('/employee-reports')}
          className="relative size-8 sm:size-10 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
          title={user?.role === 'BUILDER' || user?.role === 'ADMIN' ? 'Employee Reports Inbox' : 'Report to Builder'}
          aria-label="Employee Reports"
        >
          <MessageSquareWarning size={17} className="text-white" />
        </button>
        <button
          type="button"
          data-tour="topbar-help"
          onClick={openTutorial}
          className="relative size-8 sm:size-10 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
          title="Page & Web Guide (?)"
          aria-label="Open interactive guide"
        >
          <HelpCircle size={17} className="text-white" />
        </button>
        <button
          type="button"
          data-tour="topbar-notifications"
          onClick={() => navigate('/notifications')}
          className="relative size-8 sm:size-10 rounded-xl bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center cursor-pointer"
          title="Notifications"
          aria-label="Notifications"
        >
          <Bell size={17} className="text-white" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-red-500 text-[9px] font-black text-white ring-2 ring-[#2648E7]">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
        <button
          type="button"
          data-tour="topbar-profile"
          onClick={() => navigate('/profile')}
          className="size-8 sm:size-10 rounded-full flex items-center justify-center text-[#2648E7] font-bold text-xs sm:text-sm shrink-0 shadow-md bg-white hover:bg-gray-50 transition-colors ring-2 ring-white/20 cursor-pointer"
          title="User Profile"
        >
          {initials}
        </button>
      </div>

      {(hasLoadedTutorial || showTutorial) && (
        <Suspense fallback={null}>
          <TutorialSlideshow
            isOpen={showTutorial}
            onClose={() => setShowTutorial(false)}
            userContext={tutorialUserContext}
          />
        </Suspense>
      )}
    </header>
  );
}
