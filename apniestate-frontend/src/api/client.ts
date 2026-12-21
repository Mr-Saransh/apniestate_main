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
      if (error instanceof TypeError && retries > 0) {
        await new Promise(resolve => setTimeout(resolve, 800));
        return this.request<T>(endpoint, options, retries - 1);
      }
      if (error instanceof ApiError) throw error;
      throw new ApiError('Network Error or Backend Unavailable', 0);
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
          this.fetchAndCache<T>(endpoint, cacheKey).catch(() => {});
          return cached.data;
        }
      }
    }

    // 2. In-flight request deduplication
    if (this.inFlightRequests.has(cacheKey)) {
      return this.inFlightRequests.get(cacheKey)!;
    }

    // 3. Perform network fetch
    const fetchPromise = this.fetchAndCache<T>(endpoint, cacheKey);
    this.inFlightRequests.set(cacheKey, fetchPromise);

    try {
      return await fetchPromise;
    } finally {
      this.inFlightRequests.delete(cacheKey);
    }
  }

  private async fetchAndCache<T>(endpoint: string, cacheKey: string): Promise<ApiResponse<T>> {
    const res = await this.request<T>(endpoint, { method: 'GET' });
    if (res.success && res.data !== undefined && cacheKey.startsWith(this.cacheEpoch + ':')) {
      this.cache.set(cacheKey, { data: res, timestamp: Date.now() });
    }
    return res;
  }

  async post<T>(endpoint: string, body?: unknown): Promise<ApiResponse<T>> {
    const res = await this.request<T>(endpoint, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
    this.invalidateForEndpoint(endpoint);
    return res;
  }

  async patch<T>(endpoint: string, body?: unknown): Promise<ApiResponse<T>> {
    const res = await this.request<T>(endpoint, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
    this.invalidateForEndpoint(endpoint);
    return res;
  }

  async put<T>(endpoint: string, body?: unknown): Promise<ApiResponse<T>> {
    const res = await this.request<T>(endpoint, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    });
    this.invalidateForEndpoint(endpoint);
    return res;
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

  async delete<T>(endpoint: string): Promise<ApiResponse<T>> {
    const res = await this.request<T>(endpoint, { method: 'DELETE' });
    this.invalidateForEndpoint(endpoint);
    return res;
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

