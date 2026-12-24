import type { AuthUser } from '@/api/auth';

export interface SessionSnapshot {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  updatedAt: number;
}

const SESSION_DB_NAME = 'apni-session-v1';
const SESSION_STORE = 'session';
const SESSION_KEY = 'current';
const AUTH_CHANNEL_NAME = 'apniestate_auth_channel';
const PERSIST_FLAG_KEY = 'apniestate_session_persisted';

export const SESSION_UPDATED_EVENT = 'auth:session-updated';
export const SESSION_UNAUTHORIZED_EVENT = 'auth:unauthorized';

let sessionDbPromise: Promise<IDBDatabase> | null = null;
let authChannel: BroadcastChannel | null = null;
let persistRequested = false;

function getAuthChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!authChannel) {
    try {
      authChannel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return authChannel;
}

function openSessionDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!sessionDbPromise) {
    sessionDbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(SESSION_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SESSION_STORE)) {
          db.createObjectStore(SESSION_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        sessionDbPromise = null;
        reject(req.error || new Error('Failed to open session database'));
      };
    });
  }
  return sessionDbPromise;
}

async function idbSessionOp<T>(
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openSessionDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(SESSION_STORE, mode);
    const req = executor(tx.objectStore(SESSION_STORE));
    let result: T;
    req.onsuccess = () => {
      result = req.result;
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || req.error || new Error('Session IDB error'));
    tx.onabort = () => reject(tx.error || new Error('Session IDB aborted'));
  });
}

export function requestPersistentPwaStorage(): void {
  if (persistRequested) return;
  persistRequested = true;
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {});
  }
}

export function readLocalSession(): SessionSnapshot {
  try {
    const accessToken = localStorage.getItem('access_token') || null;
    const refreshToken = localStorage.getItem('refresh_token') || null;
    const rawUser = localStorage.getItem('user');
    let user: AuthUser | null = null;
    if (rawUser) {
      try {
        user = JSON.parse(rawUser) as AuthUser;
      } catch {
        localStorage.removeItem('user');
      }
    }
    return { accessToken, refreshToken, user, updatedAt: Date.now() };
  } catch {
    return { accessToken: null, refreshToken: null, user: null, updatedAt: 0 };
  }
}

export function hasSessionHint(): boolean {
  try {
    return (
      Boolean(localStorage.getItem('access_token')) ||
      Boolean(localStorage.getItem('refresh_token')) ||
      Boolean(localStorage.getItem('user')) ||
      localStorage.getItem(PERSIST_FLAG_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export async function saveSessionStorage(partial: {
  accessToken?: string | null;
  refreshToken?: string | null;
  user?: AuthUser | null;
}): Promise<SessionSnapshot> {
  const current = readLocalSession();
  const next: SessionSnapshot = {
    accessToken: partial.accessToken !== undefined ? partial.accessToken : current.accessToken,
    refreshToken: partial.refreshToken !== undefined ? partial.refreshToken : current.refreshToken,
    user: partial.user !== undefined ? partial.user : current.user,
    updatedAt: Date.now(),
  };

  try {
    if (next.accessToken) localStorage.setItem('access_token', next.accessToken);
    else localStorage.removeItem('access_token');

    if (next.refreshToken) localStorage.setItem('refresh_token', next.refreshToken);
    else if (partial.refreshToken === null) localStorage.removeItem('refresh_token');

    if (next.user) localStorage.setItem('user', JSON.stringify(next.user));
    else if (partial.user === null) localStorage.removeItem('user');

    if (next.accessToken || next.refreshToken) {
      localStorage.setItem(PERSIST_FLAG_KEY, '1');
    }
  } catch {
    // Ignore storage quota errors
  }

  if (typeof indexedDB !== 'undefined' && (next.accessToken || next.refreshToken)) {
    try {
      await idbSessionOp('readwrite', (store) => store.put(next, SESSION_KEY));
    } catch {
      // Best effort IndexedDB backup for iOS/Android PWA durability
    }
  }

  requestPersistentPwaStorage();
  return next;
}

export async function hydrateSessionFromBackup(): Promise<SessionSnapshot> {
  const local = readLocalSession();
  if (local.accessToken && local.refreshToken && local.user) {
    return local;
  }

  if (typeof indexedDB === 'undefined') {
    return local;
  }

  try {
    const backup = await idbSessionOp<SessionSnapshot | undefined>('readonly', (store) =>
      store.get(SESSION_KEY)
    );
    if (!backup) return local;

    // Never overwrite fresh localStorage values (e.g., if user just logged in or
    // tests injected a fixture access_token); only fill in missing fields.
    const merged: SessionSnapshot = {
      accessToken: local.accessToken || backup.accessToken || null,
      refreshToken: local.refreshToken || backup.refreshToken || null,
      user: local.user || backup.user || null,
      updatedAt: Math.max(local.updatedAt, backup.updatedAt || 0),
    };

    if (!local.accessToken && merged.accessToken) {
      localStorage.setItem('access_token', merged.accessToken);
    }
    if (!local.refreshToken && merged.refreshToken) {
      localStorage.setItem('refresh_token', merged.refreshToken);
    }
    if (!local.user && merged.user) {
      localStorage.setItem('user', JSON.stringify(merged.user));
    }
    if (merged.accessToken || merged.refreshToken) {
      localStorage.setItem(PERSIST_FLAG_KEY, '1');
    }
    return merged;
  } catch {
    return local;
  }
}

export async function clearSessionStorage(): Promise<void> {
  try {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    localStorage.removeItem(PERSIST_FLAG_KEY);
  } catch {
    // Ignore storage errors
  }

  if (typeof indexedDB !== 'undefined') {
    try {
      await idbSessionOp('readwrite', (store) => store.delete(SESSION_KEY));
    } catch {
      // Ignore IDB errors
    }
  }
}

export function broadcastSessionUpdated(snapshot: SessionSnapshot): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT, { detail: snapshot }));
  }
  getAuthChannel()?.postMessage({ type: 'SESSION_UPDATED', snapshot });
}

export function broadcastSessionCleared(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_UNAUTHORIZED_EVENT));
  }
  getAuthChannel()?.postMessage({ type: 'SESSION_CLEARED' });
}

export function subscribeSessionSync(
  onUpdated: (snapshot: SessionSnapshot) => void,
  onCleared: () => void
): () => void {
  const handleCustomUpdate = (e: Event) => {
    const detail = (e as CustomEvent<SessionSnapshot>).detail;
    if (detail) onUpdated(detail);
  };

  const handleStorage = (e: StorageEvent) => {
    if (!e.key || ['access_token', 'refresh_token', 'user'].includes(e.key)) {
      const snap = readLocalSession();
      if (!snap.accessToken && !snap.refreshToken && !snap.user) {
        onCleared();
      } else if (snap.accessToken) {
        onUpdated(snap);
      }
    }
  };

  const channel = getAuthChannel();
  const handleChannel = (e: MessageEvent) => {
    if (e.data?.type === 'SESSION_UPDATED' && e.data.snapshot) {
      const s = e.data.snapshot as SessionSnapshot;
      if (s.accessToken) localStorage.setItem('access_token', s.accessToken);
      if (s.refreshToken) localStorage.setItem('refresh_token', s.refreshToken);
      if (s.user) localStorage.setItem('user', JSON.stringify(s.user));
      onUpdated(s);
    } else if (e.data?.type === 'SESSION_CLEARED') {
      onCleared();
    }
  };

  window.addEventListener(SESSION_UPDATED_EVENT, handleCustomUpdate);
  window.addEventListener('storage', handleStorage);
  channel?.addEventListener('message', handleChannel);

  return () => {
    window.removeEventListener(SESSION_UPDATED_EVENT, handleCustomUpdate);
    window.removeEventListener('storage', handleStorage);
    channel?.removeEventListener('message', handleChannel);
  };
}

export function getTokenExpiryMs(token: string | null): number | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isJwtExpiringSoon(token: string | null, bufferMs = 120_000): boolean {
  const expMs = getTokenExpiryMs(token);
  if (expMs === null) return false;
  return expMs - bufferMs <= Date.now();
}

export async function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request('apniestate_auth_refresh', task);
  }
  return task();
}
