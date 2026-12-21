import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { authApi, type AuthUser, type LoginCredentials, type SignupCredentials, type Membership, type AuthResponse } from '@/api/auth';
import { permissionsApi } from '@/api/permissions';
import {clearOffline} from "@/field/offline";
import {loadOfflinePermissions, saveOfflinePermissions} from "@/lib/offlineSync";
import { apiClient } from '@/api/client';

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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const savedUser = localStorage.getItem('user');
    if (savedUser) {
      try {
        return JSON.parse(savedUser);
      } catch {
        localStorage.removeItem('user');
      }
    }
    return null;
  });
  const [token, setToken] = useState<string | null>(() => {
    const savedToken = localStorage.getItem('access_token');
    if (!savedToken) localStorage.removeItem('access_token');
    return savedToken || null;
  });
  const [connection,recheck]=useState(0);
  const [permissionsToken, setPermissionsToken] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (token && !user) {
      authApi.refreshToken(localStorage.getItem("refresh_token") || undefined).then((res) => {
        if (res.data?.user) {
          localStorage.setItem("access_token", res.data.accessToken);
          if (res.data.refreshToken) localStorage.setItem("refresh_token", res.data.refreshToken);
          setToken(res.data.accessToken);
          setUser(res.data.user);
          localStorage.setItem('user', JSON.stringify(res.data.user));
        }
      }).catch(() => {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        setToken(null);
      }).finally(() => {
        setIsLoading(false);
      });
      return;
    }
    if (!token && !user) {
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
      localStorage.removeItem('user');
    }
    setIsLoading(false);
  }, [token, user]);

  useEffect(()=>{
    const reconnect=()=>{apiClient.clearCache();recheck(value=>value+1);};
    window.addEventListener("online",reconnect);
    return ()=>window.removeEventListener("online",reconnect);
  },[]);

  useEffect(() => {
    let current = true;
    setPermissions([]);
    setPermissionsToken(null);
    if (token) {
      permissionsApi.getMyPermissions().then(res => {
        if (current && res.success && res.data) {
          setPermissions(res.data.permissions);
          if (user) saveOfflinePermissions(user, res.data.permissions);
        }
      }).catch(() => {
        if (current && user) {
          const cached = loadOfflinePermissions(user);
          if (cached) setPermissions(cached);
        }
      }).finally(() => {
        if (current) setPermissionsToken(token);
      });
    }
    return () => { current = false; };
  }, [token,connection]);

  useEffect(() => {
    let timer: any = null;
    const handleUnauthorized = () => {
      if (timer) return;
      timer = setTimeout(() => {
        const latestToken = localStorage.getItem('access_token');
        // If a token refresh happened concurrently, do not log out
        if (latestToken && latestToken !== token) {
          setToken(latestToken);
          timer = null;
          return;
        }

        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('user');
        setToken(null);
        setUser(null);
        const publicPages = ['/login', '/signup', '/landing'];
        if (!publicPages.includes(window.location.pathname)) {
          window.location.href = '/login';
        }
        timer = null;
      }, 600);
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
      if (timer) clearTimeout(timer);
    };
  }, [token]);

  const login = useCallback(async (credentials: LoginCredentials) => {
    apiClient.clearCache();
    const response = await authApi.login(credentials);
    if (response.success && response.data) {
      const { accessToken, refreshToken, user: userData } = response.data;
      setToken(accessToken);
      setUser(userData);
      localStorage.setItem('access_token', accessToken);
      if (refreshToken) localStorage.setItem('refresh_token', refreshToken);
      localStorage.setItem('user', JSON.stringify(userData));
    }
    return response.data as AuthResponse;
  }, []);

  const signup = useCallback(async (credentials: SignupCredentials) => {
    apiClient.clearCache();
    const response = await authApi.signup(credentials);
    if (response.success && response.data) {
      const { accessToken, refreshToken, user: userData } = response.data;
      setToken(accessToken);
      setUser(userData);
      localStorage.setItem('access_token', accessToken);
      if (refreshToken) localStorage.setItem('refresh_token', refreshToken);
      localStorage.setItem('user', JSON.stringify(userData));
    }
    return response.data as AuthResponse;
  }, []);

  const setAuthSession = useCallback((newToken: string, newUser: AuthUser) => {
    apiClient.clearCache();
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('access_token', newToken);
    localStorage.setItem('user', JSON.stringify(newUser));
  }, []);

  const logout = useCallback(async () => {
    await clearOffline().catch(()=>{});
    try {
      await authApi.logout();
    } catch {
    } finally {
      apiClient.clearCache();
      setToken(null);
      setUser(null);
      setPermissions([]);
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
      localStorage.removeItem('user');
      localStorage.removeItem('apniestate_app_mode');
    }
  }, []);

  const hasPermission = useCallback((permission: string) => {
    if (user?.role === 'ADMIN' || user?.role === 'BUILDER') return true;
    return permissions.includes(permission);
  }, [permissions, user]);

  const updateUser = useCallback((userData: AuthUser) => {
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token && !!user,
        isLoading,
        permissions,
        permissionsReady: permissionsToken === token,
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
