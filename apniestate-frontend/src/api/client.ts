import {
  clearAllOfflineData,
  enqueueOfflineMutation,
  getCurrentScopeKey,
  isQueueableMutation,
  loadOfflineGet,
  saveOfflineGet,
  syncOfflineOutbox,
  type OutboxMutation,
  type SyncMethod,
} from '@/lib/offlineSync';

export function resolveApiBase(rawUrl: string | undefined = import.meta.env.VITE_API_URL): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '/api';
  if (/^https?:\/\//i.test(trimmed) && !trimmed.endsWith('/api')) {
    return `${trimmed}/api`;
  }
  return trimmed;
}

export const API_BASE = resolveApiBase();

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  queued?: boolean;
  offline?: boolean;
  offlineCached?: boolean;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

interface CacheEntry<T> {
  data: ApiResponse<T>;
  timestamp: number;
}

interface GetOptions {
  ttl?: number;
  noCache?: boolean;
  noOfflineCache?: boolean;
}

export interface MutationOptions {
  skipOfflineQueue?: boolean;
  offlineLabel?: string;
}

class ApiClient {
  private cacheSession: string | null = null;
  private cacheEpoch = 0;
  private cache = new Map<string, CacheEntry<any>>();
  private inFlightRequests = new Map<string, Promise<ApiResponse<any>>>();
  private defaultTtl = 30000; // 30 seconds default in-memory cache
  private refreshPromise: Promise<string | null> | null = null;

  private getToken(): string | null {
    return localStorage.getItem('access_token');
  }

  private async tryRefreshToken(): Promise<string | null> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      try {
        const storedRefreshToken = localStorage.getItem('refresh_token');
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(storedRefreshToken ? { 'Authorization': `Bearer ${storedRefreshToken}` } : {})
          },
          body: JSON.stringify({ refreshToken: storedRefreshToken || undefined }),
          credentials: 'include',
        });

        if (!res.ok) return null;
        const json = await res.json();
        const newAccessToken = json?.data?.accessToken || json?.accessToken;
        const newRefreshToken = json?.data?.refreshToken || json?.refreshToken;

        if (storedRefreshToken !== localStorage.getItem("refresh_token")) return this.getToken();
        if (newAccessToken) {
          localStorage.setItem('access_token', newAccessToken);
          if (newRefreshToken) localStorage.setItem('refresh_token', newRefreshToken);
          return newAccessToken;
        }
        return null;
      } catch {
        return null;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  /**
   * Clears in-memory cache. If a pattern is provided, clears matching keys.
   */
  clearCache(pattern?: string): void {
    if (!pattern) {
      this.cache.clear();
      this.inFlightRequests.clear();
      this.cacheEpoch++;
      return;
    }
    for (const key of this.cache.keys()) {
      if (key.includes(pattern)) {
        this.cache.delete(key);
      }
    }
  }

  private invalidateForEndpoint(endpoint: string): void {
    // Determine base resource path (e.g., /cashbook, /finance, /dues, /projects)
    const base = endpoint.split('?')[0].split('/')[1];
    if (base) {
      this.clearCache(`/${base}`);
    } else {
      this.clearCache();
    }
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
    retries = 2
  ): Promise<ApiResponse<T>> {
    const token = this.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...((options.headers as Record<string, string>) || {}),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
      });

      const methodUpper = (options.method || 'GET').toUpperCase();
      // Retry idempotent read requests on transient 5xx server errors
      if (response.status >= 500 && retries > 0 && (methodUpper === 'GET' || methodUpper === 'HEAD')) {
        await new Promise(resolve => setTimeout(resolve, 800));
        return this.request<T>(endpoint, options, retries - 1);
      }

      if (response.status === 204) {
        return { success: true };
      }

      let json;
      try {
        json = await response.json();
      } catch (e) {
        throw new ApiError(
          `Server returned HTTP ${response.status} without valid JSON payload`,
          response.status
        );
      }

      if (response.status === 402) {
        this.clearCache();
        window.dispatchEvent(new Event("workspace:locked"));
      }
      if (!response.ok) {
        // Automatic silent token refresh & retry on 401
        if (response.status === 401 && !endpoint.includes('/auth/login') && !endpoint.includes('/auth/refresh') && retries > 0) {
          const refreshedToken = await this.tryRefreshToken();
          if (refreshedToken) {
            const retriedOptions = {
              ...options,
              headers: {
                ...headers,
                'Authorization': `Bearer ${refreshedToken}`,
              },
            };
            return this.request<T>(endpoint, retriedOptions, retries - 1);
          } else {
            // Only fire unauthorized if silent refresh genuinely failed
            window.dispatchEvent(new CustomEvent('auth:unauthorized'));
          }
        }
        let errorMsg =
          (typeof json?.error === 'string' ? json.error : json?.error?.message) ||
          json?.message ||
          'Something went wrong';

        if (json?.error?.details && typeof json.error.details === 'object') {
          const detailEntries = Object.entries(json.error.details)
            .map(([field, errs]) => `${field}: ${Array.isArray(errs) ? errs.join(', ') : errs}`)
            .filter(Boolean);
          if (detailEntries.length > 0) {
            errorMsg = `${errorMsg} (${detailEntries.join('; ')})`;
          }
        }

        throw new ApiError(
          errorMsg,
          response.status,
          typeof json?.error === 'object' ? json.error?.code : undefined
        );
      }

      return json;
    } catch (error) {
      // Retry on Network Errors (fetch throws TypeError)
      if (error instanceof TypeError && retries > 0 && navigator.onLine) {
        await new Promise(resolve => setTimeout(resolve, 800));
        return this.request<T>(endpoint, options, retries - 1);
      }
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        navigator.onLine
          ? 'Network Error or Backend Unavailable'
          : 'You are offline — changes will sync automatically when connected',
        0
      );
    }
  }

  async get<T>(endpoint: string, getOptions?: GetOptions): Promise<ApiResponse<T>> {
    const ttl = getOptions?.ttl ?? this.defaultTtl;
    const noCache = getOptions?.noCache ?? false;
    const session = this.getToken();
    if (this.cacheSession !== session) {
      this.clearCache();
      this.cacheSession = session;
    }
    const cacheKey = this.cacheEpoch + ":" + endpoint;

    // 1. Check in-memory cache if not bypassed
    if (!noCache) {
      const cached = this.cache.get(cacheKey);
      if (cached) {
        const age = Date.now() - cached.timestamp;
        if (age < ttl) {
          // Fresh cache hit - return instantly (0ms)
          return cached.data;
        } else if (age < ttl * 3) {
          // SWR: return stale data immediately and refresh silently in background
          if (navigator.onLine) {
            this.fetchAndCache<T>(endpoint, cacheKey, getOptions).catch(() => {});
          }
          return cached.data;
        }
      }
    }

    // 2. In-flight request deduplication
    if (this.inFlightRequests.has(cacheKey)) {
      return this.inFlightRequests.get(cacheKey)!;
    }

    // 3. Perform network fetch (with IndexedDB offline fallback)
    const fetchPromise = this.fetchAndCache<T>(endpoint, cacheKey, getOptions);
    this.inFlightRequests.set(cacheKey, fetchPromise);

    try {
      return await fetchPromise;
    } finally {
      this.inFlightRequests.delete(cacheKey);
    }
  }

  private async fetchAndCache<T>(
    endpoint: string,
    cacheKey: string,
    getOptions?: GetOptions
  ): Promise<ApiResponse<T>> {
    try {
      const res = await this.request<T>(endpoint, { method: 'GET' });
      if (res.success && res.data !== undefined && cacheKey.startsWith(this.cacheEpoch + ':')) {
        this.cache.set(cacheKey, { data: res, timestamp: Date.now() });
        void saveOfflineGet(endpoint, res);
      }
      return res;
    } catch (err) {
      const isNetworkFailure =
        !navigator.onLine || (err instanceof ApiError && err.status === 0);
      if (isNetworkFailure && !getOptions?.noOfflineCache) {
        const offlineCached = await loadOfflineGet<ApiResponse<T>>(endpoint);
        if (offlineCached) {
          const fallback: ApiResponse<T> = { ...offlineCached, offlineCached: true };
          if (cacheKey.startsWith(this.cacheEpoch + ':')) {
            this.cache.set(cacheKey, { data: fallback, timestamp: Date.now() });
          }
          return fallback;
        }
      }
      throw err;
    }
  }

  private buildOptimisticData<T>(endpoint: string, body: unknown, queuedId: string): T {
    const idFromPath = endpoint.split('?')[0].split('/').filter(Boolean).pop();
    const base =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    return {
      ...base,
      id: (base.id as string) || idFromPath || `offline_${queuedId}`,
      _offlinePending: true,
    } as T;
  }

  private async mutate<T>(
    method: SyncMethod,
    endpoint: string,
    body?: unknown,
    mutationOptions?: MutationOptions
  ): Promise<ApiResponse<T>> {
    const canQueue =
      !mutationOptions?.skipOfflineQueue &&
      isQueueableMutation(method, endpoint) &&
      Boolean(getCurrentScopeKey());

    const queueFallback = async () => {
      const item = await enqueueOfflineMutation(
        method,
        endpoint,
        body,
        mutationOptions?.offlineLabel
      );
      this.invalidateForEndpoint(endpoint);
      return {
        success: true,
        queued: true,
        offline: true,
        data: this.buildOptimisticData<T>(endpoint, body, item.id),
        message: 'Saved offline — will sync automatically when connected',
      } satisfies ApiResponse<T>;
    };

    if (canQueue && !navigator.onLine) {
      return queueFallback();
    }

    try {
      const res = await this.request<T>(endpoint, {
        method,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      this.invalidateForEndpoint(endpoint);
      return res;
    } catch (err) {
      if (canQueue && (err instanceof TypeError || (err instanceof ApiError && err.status === 0))) {
        return queueFallback();
      }
      throw err;
    }
  }

  async syncOfflineQueue(includeFailed = false): Promise<{ synced: number; failed: number }> {
    return syncOfflineOutbox(
      {
        verifyLicense: async () => {
          const scope = getCurrentScopeKey();
          if (!scope) return false;
          const u = JSON.parse(localStorage.getItem('user') || 'null');
          const res = await this.request<{
            is_active?: boolean;
            company_id?: string | null;
            actor_id?: string;
            role?: string;
          }>('/subscription/entitlements', { method: 'GET' }, 1);
          const data = res?.data;
          if (!data?.is_active) return false;
          if (data.actor_id && u?.id && data.actor_id !== u.id) return false;
          if (data.company_id && u?.company_id && data.company_id !== u.company_id) return false;
          if (data.role && u?.role && data.role !== u.role) return false;
          return true;
        },
        replay: async (item: OutboxMutation) => {
          await this.request(
            item.endpoint,
            {
              method: item.method,
              headers: {
                'X-Idempotency-Key': item.idempotencyKey,
                'X-Offline-Sync': '1',
              },
              body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
            },
            1
          );
          this.invalidateForEndpoint(item.endpoint);
        },
        onSynced: () => {
          this.clearCache();
        },
      },
      { includeFailed }
    );
  }

  async clearOfflineStorage(): Promise<void> {
    await clearAllOfflineData();
  }

  async post<T>(endpoint: string, body?: unknown, mutationOptions?: MutationOptions): Promise<ApiResponse<T>> {
    return this.mutate<T>('POST', endpoint, body, mutationOptions);
  }

  async patch<T>(endpoint: string, body?: unknown, mutationOptions?: MutationOptions): Promise<ApiResponse<T>> {
    return this.mutate<T>('PATCH', endpoint, body, mutationOptions);
  }

  async put<T>(endpoint: string, body?: unknown, mutationOptions?: MutationOptions): Promise<ApiResponse<T>> {
    return this.mutate<T>('PUT', endpoint, body, mutationOptions);
  }

  async privateImage(endpoint:string,retry=true):Promise<Blob> {
    const response=await fetch(API_BASE+endpoint,{headers:{Authorization:"Bearer "+this.getToken()},cache:"no-store"});
    if(response.status===402) window.dispatchEvent(new Event("workspace:locked"));
    if(response.status===401&&retry&&await this.tryRefreshToken())return this.privateImage(endpoint,false);
    if(!response.ok||response.headers.get("content-type")!=="image/jpeg") throw new Error("Photo unavailable");
    return response.blob();
  }

  async upload<T>(endpoint: string, formData: FormData,retry=true): Promise<ApiResponse<T>> {
    const token = this.getToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if(response.status===401&&retry&&await this.tryRefreshToken())return this.upload<T>(endpoint,formData,false);
    if(response.status===402) window.dispatchEvent(new Event('workspace:locked'));
    
    const json = await response.json();
    if (!response.ok) {
      const errorMsg =
        (typeof json?.error === 'string' ? json.error : json?.error?.message) ||
        json?.message ||
        'Upload failed';
      throw new ApiError(errorMsg, response.status);
    }
    this.invalidateForEndpoint(endpoint);
    return json;
  }

  async delete<T>(endpoint: string, mutationOptions?: MutationOptions): Promise<ApiResponse<T>> {
    return this.mutate<T>('DELETE', endpoint, undefined, mutationOptions);
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const apiClient = new ApiClient();
export type { ApiResponse };

