import { useEffect, useState, type ReactNode } from "react";
import { OfflineDesk, SyncStatus } from "@/field/OfflineDesk";
import { remember } from "@/field/offline";
import { loadOfflineLicense, saveOfflineLicense } from "@/lib/offlineSync";
import OfflineSyncDock from "@/components/shared/OfflineSyncDock";
import { Navigate, Link, useLocation } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiClient, ApiError } from "@/api/client";
import type { CompanyEntitlements } from "@/api/subscription";

type License = CompanyEntitlements & { server_time?: string; actor_id?: string; role?: string };
type Purchase = { id: string; plan: string; price: number; start_date: string; status: string };

const scopeForUser = (user: ReturnType<typeof useAuth>["user"], reload: number) =>
  `${user?.id || ""}:${user?.company_id || ""}:${user?.role || ""}:${reload}`;

export default function SubscriptionGate({ children }: { children: ReactNode }) {
  const { user, token, logout, updateUser, isLoading } = useAuth();
  const location = useLocation();
  const [state, set] = useState<{ scope: string; license?: License; failed?: boolean; networkError?: boolean }>();
  const [reload, refresh] = useState(0);
  const [history, show] = useState<Purchase[]>();
  const [fullAppOffline, setFullAppOffline] = useState(false);
  const owner = ["BUILDER", "ADMIN"].includes(user?.role || "");
  const scope = scopeForUser(user, reload);
  const hasSession = Boolean(token && user);

  useEffect(() => {
    if (!hasSession) return;
    let valid = true;
    let failed = false;
    let inactive = false;
    let cutoff = Infinity;
    let foreground = false;
    let timer: number;
    let pollTimer: number;
    const lock = () => {
      if (user?.role === "SITE_SUPERVISOR") remember(user, { issued: 0, until: 0 });
      apiClient.clearCache();
      set(undefined);
      refresh((n) => n + 1);
    };
    window.addEventListener("workspace:locked", lock);
    window.addEventListener("online", reconnect);
    function reconnect() {
      if (failed || inactive) lock();
    }
    // Re-open a locked workspace when its owner renews or the platform extends a trial.
    function resume() {
      if (document.hidden || !navigator.onLine || foreground || !valid) return;
      if (Date.now() >= cutoff) {
        lock();
        return;
      }
      if (!inactive && !failed) return;
      foreground = true;
      apiClient
        .get<License>("/subscription/entitlements", { noCache: true })
        .then(({ data }) => {
          if (valid && (data?.is_active || (failed && data))) lock();
        })
        .catch(() => {})
        .finally(() => {
          foreground = false;
        });
    }
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", restore);
    function restore(event: PageTransitionEvent) {
      if (event.persisted) lock();
    }
    apiClient
      .get<License>("/subscription/entitlements", { noCache: true })
      .then(({ data }) => {
        if (!valid) return;
        if (!data) throw Error();
        if (user && user.subscription_status !== data.status) updateUser({ ...user, subscription_status: data.status });
        if (user && data.is_active) {
          saveOfflineLicense(user, data);
        }
        if (user?.role === "SITE_SUPERVISOR") {
          const issued = Date.now();
          const remaining = data.is_demo ? 86400000 : Date.parse(data.expires_at || "") - Date.parse(data.server_time || "");
          const ok = data.is_active && data.actor_id === user.id && data.company_id === user.company_id && data.role === user.role;
          remember(user, { issued, until: ok && remaining > 0 ? issued + Math.min(remaining, 86400000) : 0 });
        }
        inactive = !data.is_active;
        set({ scope, license: data });
        if (inactive) {
          pollTimer = window.setInterval(resume, 30000);
        } else if (data.is_active && data.expires_at && !data.is_demo) {
          const delay = Date.parse(data.expires_at) - Date.parse(data.server_time || new Date().toISOString());
          cutoff = Date.now() + delay;
          timer = window.setTimeout(lock, Math.min(2147483647, Math.max(100, delay)));
        }
      })
      .catch((err) => {
        if (!valid) return;
        failed = true;
        const networkError =
          !navigator.onLine || (err instanceof ApiError && err.status === 0) || err instanceof TypeError;
        set({ scope, failed: true, networkError });
      });
    return () => {
      valid = false;
      clearTimeout(timer);
      clearInterval(pollTimer);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("workspace:locked", lock);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("pageshow", restore);
    };
  }, [hasSession, scope]);

  if (isLoading) return null;
  if (!token || !user) return <Navigate to="/login" replace />;
  if (!state || state.scope !== scope) return <main className="loading-page" role="status">Checking workspace access...</main>;
  const license = state.license;

  // Preserve dedicated field desk on /operations offline for site supervisors (with one-tap toggle to full offline app),
  // while letting all other roles & routes continue seamlessly inside the full web app using their cached license lease.
  if (state.failed && state.networkError) {
    const isSupervisorFieldRoute =
      !navigator.onLine &&
      user.role === "SITE_SUPERVISOR" &&
      location.pathname.startsWith("/operations") &&
      !fullAppOffline;
    if (isSupervisorFieldRoute) {
      return <OfflineDesk onOpenFullApp={() => setFullAppOffline(true)} />;
    }
    const cachedLease = loadOfflineLicense(user);
    if (cachedLease) {
      return (
        <>
          {children}
          <SyncStatus />
          <OfflineSyncDock offlineMode={!navigator.onLine} />
        </>
      );
    }
    if (!navigator.onLine && user.role === "SITE_SUPERVISOR") {
      return <OfflineDesk />;
    }
  }

  if (license?.is_active) {
    return (
      <>
        {children}
        <SyncStatus />
        <OfflineSyncDock />
      </>
    );
  }
  if (owner && !state.failed) {
    if (!user.profile_completed) return <Navigate to="/complete-profile" replace />;
    if (license?.status === "PENDING_TRIAL") return <Navigate to="/pending-approval" replace />;
    if (license?.status === "NONE") return <Navigate to="/subscription" replace />;
  }
  return (
    <main className="min-h-screen grid place-items-center p-5 bg-slate-50">
      <section className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-7 shadow-sm text-slate-900">
        <LockKeyhole size={32} color="#2648e7" />
        <h1 className="text-2xl font-bold mt-5">{state.failed ? "Unable to verify access" : "Subscription Expired"}</h1>
        <p className="my-4 text-slate-600">
          {state.failed
            ? "Check your connection and try again."
            : owner
              ? "Your records are safe. Renew to reopen this workspace and continue with your existing projects."
              : "Contact your organization owner to renew access. Your work has been saved."}
        </p>
        {owner && license && (
          <Link
            className="block bg-blue-700 text-white rounded-lg p-3 text-center font-semibold"
            to={license.status === "TRIAL_EXPIRED" ? "/subscription" : "/renew"}
          >
            Renew subscription
          </Link>
        )}
        <div className="flex flex-wrap gap-4 mt-5 text-sm text-blue-700">
          {import.meta.env.VITE_SUPPORT_EMAIL && (
            <a href={"mailto:" + import.meta.env.VITE_SUPPORT_EMAIL}>Account support</a>
          )}
          <button onClick={() => refresh((n) => n + 1)}>Check again</button>
          {owner && (
            <button
              onClick={() =>
                apiClient
                  .get<Purchase[]>("/subscription/history", { noCache: true })
                  .then((r) => show(r.data || []))
                  .catch(() => show([]))
              }
            >
              Billing history
            </button>
          )}
          <button onClick={() => logout()}>Sign out</button>
        </div>
        {history && (
          <div className="mt-4 text-sm">
            {history.length === 0 && "No billing history available."}
            {history.map((p) => (
              <p key={p.id}>
                {p.start_date.slice(0, 10)} / {p.plan} / INR {p.price} / {p.status}
              </p>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
