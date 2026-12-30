import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import { authApi, type AuthUser, type LoginCredentials, type SignupCredentials, type Membership, type AuthResponse } from '@/api/auth';
import { permissionsApi } from '@/api/permissions';
import { clearOffline } from "@/field/offline";
import { loadOfflinePermissions, saveOfflinePermissions } from "@/lib/offlineSync";
import { apiClient } from '@/api/client';
import {
  clearSessionStorage,
  getTokenExpiryMs,
  hasSessionHint,
  hydrateSessionFromBackup,
  isJwtExpiringSoon,
  readLocalSession,
  saveSessionStorage,
  subscribeSessionSync,
} from '@/lib/sessionStorage';

interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  permissions: string[];
  permissionsReady: boolean;
  hasPermission: (permission: string) => boolean;
  login: (credentials: LoginCredentials) => Promise<AuthResponse>;
  signup: (credentials: SignupCredentials) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  setAuthSession: (token: string, user: AuthUser) => void;
  updateUser: (userData: AuthUser) => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

const scopeKeyFor = (u: AuthUser | null) =>
  u ? `${u.id}:${u.company_id || ''}:${u.role || ''}` : '';

export function AuthProvider({ children }: { children: ReactNode }) {
  const initialLocal = readLocalSession();
  const [user, setUser] = useState<AuthUser | null>(initialLocal.user);
  const [token, setToken] = useState<string | null>(initialLocal.accessToken);
  const [connection, recheck] = useState(0);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    // Only block UI while booting if session appears incomplete or expired JWT needs silent refresh
    if (initialLocal.accessToken && initialLocal.user && !isJwtExpiringSoon(initialLocal.accessToken, 90_000)) {
      return false;
    }
    return hasSessionHint();
  });
  const bootStartedRef = useRef(false);
  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (bootStartedRef.current) return;
    bootStartedRef.current = true;
    let mounted = true;

    const initializeSession = async () => {
      try {
        const hydrated = await hydrateSessionFromBackup();
        if (!mounted) return;

        const needsRefresh =
          ((!hydrated.accessToken || !hydrated.user) && (hydrated.refreshToken || hasSessionHint())) ||
          (hydrated.accessToken && isJwtExpiringSoon(hydrated.accessToken, 120_000));

        if (hydrated.accessToken && hydrated.user) {
          setToken(hydrated.accessToken);
          setUser(hydrated.user);
          if (!needsRefresh) {
            // Persist IDB backup cleanly for active sessions without racing boot refresh
            void saveSessionStorage({
              accessToken: hydrated.accessToken,
              refreshToken: hydrated.refreshToken,
              user: hydrated.user,
            });
          }
        }

        if (needsRefresh && (typeof navigator === 'undefined' || navigator.onLine)) {
          const outcome = await apiClient.tryRefreshTokenWithStatus();
          if (!mounted) return;
          if (outcome.status === 'refreshed') {
            const latest = readLocalSession();
            if (latest.accessToken) setToken(latest.accessToken);
            if (latest.user) setUser(latest.user);
          } else if (outcome.status === 'invalid') {
            setToken(null);
            setUser(null);
          }
          // On 'transient' / offline error, preserve hydrated session so user is NOT logged out!
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    void initializeSession();
    return () => {
      mounted = false;
    };
  }, []);

  // Keep React auth state synchronized across silent background rotations and browser tabs
  useEffect(() => {
    return subscribeSessionSync(
      (snapshot) => {
        if (snapshot.accessToken) setToken(snapshot.accessToken);
        if (snapshot.user) setUser(snapshot.user);
      },
      () => {
        setToken(null);
        setUser(null);
        setPermissions([]);
      }
    );
  }, []);

  // Proactive background & lifecycle silent token refresh (PWA resume, focus, reconnect)
  useEffect(() => {
    if (refreshTimerRef.current) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }

    if (token) {
      const expMs = getTokenExpiryMs(token);
      if (expMs !== null) {
        const delayMs = Math.max(10_000, Math.min(2_147_483_647, expMs - Date.now() - 120_000));
        refreshTimerRef.current = window.setTimeout(() => {
          if (typeof navigator === 'undefined' || navigator.onLine) {
            void apiClient.ensureFreshTokenIfNeeded(180_000);
          }
        }, delayMs);
      }
    }

    const handleResumeOrFocus = () => {
      if (document.hidden || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      void apiClient.ensureFreshTokenIfNeeded(180_000);
    };

    const handleOnline = () => {
      apiClient.clearCache();
      void apiClient.ensureFreshTokenIfNeeded(180_000).finally(() => {
        recheck((value) => value + 1);
      });
    };

    window.addEventListener('focus', handleResumeOrFocus);
    document.addEventListener('visibilitychange', handleResumeOrFocus);
    window.addEventListener('pageshow', handleResumeOrFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      window.removeEventListener('focus', handleResumeOrFocus);
      document.removeEventListener('visibilitychange', handleResumeOrFocus);
      window.removeEventListener('pageshow', handleResumeOrFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [token]);

  const activeScope = scopeKeyFor(user);
  const hasToken = Boolean(token);

  useEffect(() => {
    let current = true;
    if (isLoading) return;
    if (!hasToken || !user) {
      setPermissions([]);
      setLoadedScope(null);
      return;
    }

    const cached = loadOfflinePermissions(user);
    if (cached && loadedScope !== activeScope) {
      setPermissions(cached);
    }

    permissionsApi.getMyPermissions().then((res) => {
      if (current && res.success && res.data) {
        setPermissions(res.data.permissions);
        saveOfflinePermissions(user, res.data.permissions);
      }
    }).catch(() => {
      if (current && cached) {
        setPermissions(cached);
      }
    }).finally(() => {
      if (current) setLoadedScope(activeScope);
    });

    return () => { current = false; };
  }, [activeScope, hasToken, isLoading, connection]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleUnauthorized = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        const latest = readLocalSession();
        // Only treat as confirmed logout if tryRefreshTokenWithStatus cleared invalid credentials
        if (latest.accessToken) {
          setToken(latest.accessToken);
          if (latest.user) setUser(latest.user);
          return;
        }

        void clearSessionStorage();
        setToken(null);
        setUser(null);
        setPermissions([]);
        const path = window.location.pathname;
        const publicPages = ['/login', '/signup', '/landing', '/'];
        if (!publicPages.includes(path) && !path.startsWith('/apni-admin')) {
          window.location.href = '/login';
        }
      }, 300);
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
      if (timer) clearTimeout(timer);
    };
  }, []);

  const login = useCallback(async (credentials: LoginCredentials) => {
    apiClient.clearCache();
    const response = await authApi.login(credentials);
    if (response.success && response.data) {
      const { accessToken, refreshToken, user: userData } = response.data;
      await saveSessionStorage({
        accessToken,
        refreshToken: refreshToken ?? null,
        user: userData,
      });
      setToken(accessToken);
      setUser(userData);
    }
    return response.data as AuthResponse;
  }, []);

  const signup = useCallback(async (credentials: SignupCredentials) => {
    apiClient.clearCache();
    const response = await authApi.signup(credentials);
    if (response.success && response.data) {
      const { accessToken, refreshToken, user: userData } = response.data;
      await saveSessionStorage({
        accessToken,
        refreshToken: refreshToken ?? null,
        user: userData,
      });
      setToken(accessToken);
      setUser(userData);
    }
    return response.data as AuthResponse;
  }, []);

  const setAuthSession = useCallback((newToken: string, newUser: AuthUser) => {
    apiClient.clearCache();
    setToken(newToken);
    setUser(newUser);
    void saveSessionStorage({ accessToken: newToken, user: newUser });
  }, []);

  const logout = useCallback(async () => {
    await clearOffline().catch(() => {});
    try {
      await apiClient.post('/auth/logout', undefined, {
        skipOfflineQueue: true,
      });
    } catch {
      // Proceed with local cleanup even if offline
    } finally {
      apiClient.clearCache();
      await clearSessionStorage();
      localStorage.removeItem('apniestate_app_mode');
      setToken(null);
      setUser(null);
      setPermissions([]);
      setLoadedScope(null);
    }
  }, []);

  const hasPermission = useCallback((permission: string) => {
    if (user?.role === 'ADMIN' || user?.role === 'BUILDER') return true;
    if (permission === 'projects.create' || permission === 'projects.update' || permission === 'projects.delete') {
      return false;
    }
    return permissions.includes(permission);
  }, [permissions, user]);

  const updateUser = useCallback((userData: AuthUser) => {
    setUser(userData);
    void saveSessionStorage({ user: userData });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token && !!user,
        isLoading,
        permissions,
        permissionsReady: loadedScope === activeScope && Boolean(token && user),
        hasPermission,
        login,
        signup,
        logout,
        setAuthSession,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
