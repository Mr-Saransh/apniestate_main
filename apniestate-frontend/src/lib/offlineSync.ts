const DB_NAME = 'apni-offline-v2';
const DB_VERSION = 1;
const KV_STORE = 'kv';
const OUTBOX_STORE = 'outbox';

export const OFFLINE_QUEUE_CHANGED_EVENT = 'offline:queue-changed';
export const OFFLINE_SYNCED_EVENT = 'offline:synced';
export const OFFLINE_STATUS_EVENT = 'offline:network-status';

export type SyncMethod = 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface OutboxMutation {
  id: string;
  scope: string;
  seq: number;
  method: SyncMethod;
  endpoint: string;
  body?: unknown;
  label: string;
  idempotencyKey: string;
  createdAt: number;
  status: 'PENDING' | 'FAILED';
  retries: number;
  lastError?: string;
}

export interface OfflineLicenseLease {
  company_id: string;
  actor_id: string;
  role: string;
  status: string;
  is_demo?: boolean;
  expires_at?: string | null;
  lease_until: number;
  issued_at: number;
}

interface CachedGetRecord<T = unknown> {
  data: T;
  cachedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let syncInFlight: Promise<{ synced: number; failed: number }> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KV_STORE)) {
          db.createObjectStore(KV_STORE);
        }
        if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
          const store = db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
          store.createIndex('by_scope', 'scope', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error || new Error('Failed to open offline database'));
      };
    });
  }
  return dbPromise;
}

async function idbRequest<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = executor(store);
    let result: T;
    req.onsuccess = () => {
      result = req.result;
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || req.error || new Error('Offline storage error'));
    tx.onabort = () => reject(tx.error || new Error('Offline storage aborted'));
  });
}

export function getCurrentScopeKey(): string | null {
  try {
    const token = localStorage.getItem('access_token');
    const rawUser = localStorage.getItem('user');
    if (!token || !rawUser) return null;
    const u = JSON.parse(rawUser) as { id?: string; company_id?: string | null; role?: string };
    if (!u?.id) return null;
    return JSON.stringify([u.id, u.company_id || '', u.role || '']);
  } catch {
    return null;
  }
}

export function dispatchQueueChanged(): void {
  window.dispatchEvent(new Event(OFFLINE_QUEUE_CHANGED_EVENT));
}

export function isCacheableGetEndpoint(endpoint: string): boolean {
  const clean = endpoint.split('?')[0].toLowerCase();
  const excludedPrefixes = [
    '/auth/',
    '/admin-panel/',
    '/subscription/',
    '/cloudinary/',
    '/cron/',
    '/health',
  ];
  return !excludedPrefixes.some((p) => clean.startsWith(p));
}

export function isQueueableMutation(method: string, endpoint: string): method is SyncMethod {
  const upper = method.toUpperCase();
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(upper)) return false;
  const clean = endpoint.split('?')[0].toLowerCase();
  const blockedPrefixes = [
    '/auth/',
    '/subscription/',
    '/admin-panel/',
    '/cloudinary/',
    '/companies/create',
    '/companies/delete',
    '/users/me/',
    '/documents/upload',
    '/attachments/',
  ];
  return !blockedPrefixes.some((p) => clean.startsWith(p));
}

export function describeMutation(method: SyncMethod, endpoint: string): string {
  const clean = endpoint.split('?')[0].toLowerCase();
  const verb = method === 'POST' ? 'Save' : method === 'DELETE' ? 'Delete' : 'Update';
  if (clean.includes('/tasks')) return `${verb} Task`;
  if (clean.includes('/dpr')) return `${verb} Daily Report`;
  if (clean.includes('/labour-logs')) return `${verb} Labour Log`;
  if (clean.includes('/field')) return 'Field Attendance / Location';
  if (clean.includes('/attendance')) return `${verb} Attendance`;
  if (clean.includes('/leaves')) return `${verb} Leave Request`;
  if (clean.includes('/expenses')) return `${verb} Expense`;
  if (clean.includes('/finance/dues')) return 'Record Due Payment';
  if (clean.includes('/finance/quotations')) return `${verb} Quotation`;
  if (clean.includes('/finance') || clean.includes('/cashbook')) return `${verb} Finance Entry`;
  if (clean.includes('/material-requests')) return `${verb} Material Request`;
  if (clean.includes('/purchase/actions')) return 'Procurement Action';
  if (clean.includes('/inventory')) return `${verb} Inventory`;
  if (clean.includes('/equipment-logs')) return 'Log Equipment Usage';
  if (clean.includes('/equipment')) return `${verb} Equipment`;
  if (clean.includes('/milestones')) return `${verb} Milestone`;
  if (clean.includes('/projects')) return `${verb} Project`;
  if (clean.includes('/sites')) return `${verb} Site`;
  if (clean.includes('/vendors')) return `${verb} Vendor`;
  if (clean.includes('/subcontractors')) return `${verb} Subcontractor Item`;
  if (clean.includes('/crm/leads')) return `${verb} CRM Lead`;
  if (clean.includes('/crm/followups')) return `${verb} Follow-up`;
  if (clean.includes('/crm/activities')) return `${verb} CRM Activity`;
  if (clean.includes('/crm/deals')) return `${verb} CRM Deal`;
  if (clean.includes('/crm/hrm')) return `${verb} HRM Record`;
  if (clean.includes('/notifications')) return 'Update Notification';
  return `${verb} ${clean.split('/').filter(Boolean)[0] || 'Record'}`;
}

export async function saveOfflineGet<T>(endpoint: string, data: T): Promise<void> {
  if (!isCacheableGetEndpoint(endpoint)) return;
  const scope = getCurrentScopeKey();
  if (!scope) return;
  try {
    const key = `${scope}:get:${endpoint}`;
    const record: CachedGetRecord<T> = { data, cachedAt: Date.now() };
    await idbRequest(KV_STORE, 'readwrite', (store) => store.put(record, key));
  } catch {
    // Best-effort offline cache write
  }
}

export async function loadOfflineGet<T>(endpoint: string, maxAgeMs = 7 * 24 * 60 * 60 * 1000): Promise<T | null> {
  if (!isCacheableGetEndpoint(endpoint)) return null;
  const scope = getCurrentScopeKey();
  if (!scope) return null;
  try {
    const key = `${scope}:get:${endpoint}`;
    const record = await idbRequest<CachedGetRecord<T> | undefined>(KV_STORE, 'readonly', (store) => store.get(key));
    if (!record) return null;
    if (Date.now() - record.cachedAt > maxAgeMs) return null;
    return record.data;
  } catch {
    return null;
  }
}

const LICENSE_STORAGE_PREFIX = 'apniestate_license_lease_';
const PERMS_STORAGE_PREFIX = 'apniestate_perms_';

export function saveOfflineLicense(
  user: { id: string; company_id?: string | null; role: string },
  license: { company_id?: string | null; actor_id?: string; role?: string; status: string; is_active?: boolean; is_demo?: boolean; expires_at?: string | null; server_time?: string }
): void {
  if (!user?.id || !license?.is_active) return;
  if (license.actor_id && license.actor_id !== user.id) return;
  if (license.role && license.role !== user.role) return;
  const now = Date.now();
  const remaining = license.is_demo
    ? 86400000 * 3
    : license.expires_at
      ? Math.max(0, Date.parse(license.expires_at) - Date.parse(license.server_time || new Date().toISOString()))
      : 86400000 * 3;
  if (remaining <= 0) return;

  const lease: OfflineLicenseLease = {
    company_id: license.company_id || user.company_id || '',
    actor_id: user.id,
    role: user.role,
    status: license.status,
    is_demo: license.is_demo,
    expires_at: license.expires_at || null,
    issued_at: now,
    lease_until: now + Math.min(remaining, 86400000 * 3),
  };
  try {
    localStorage.setItem(
      `${LICENSE_STORAGE_PREFIX}${user.id}_${user.company_id || ''}_${user.role}`,
      JSON.stringify(lease)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineLicense(
  user: { id: string; company_id?: string | null; role: string } | null | undefined
): OfflineLicenseLease | null {
  if (!user?.id) return null;
  try {
    const raw = localStorage.getItem(`${LICENSE_STORAGE_PREFIX}${user.id}_${user.company_id || ''}_${user.role}`);
    if (!raw) return null;
    const lease = JSON.parse(raw) as OfflineLicenseLease;
    if (lease.actor_id !== user.id || lease.role !== user.role) return null;
    if ((lease.company_id || '') !== (user.company_id || '')) return null;
    if (Date.now() >= lease.lease_until) return null;
    if (lease.expires_at && !lease.is_demo && Date.now() >= Date.parse(lease.expires_at)) return null;
    return lease;
  } catch {
    return null;
  }
}

export function saveOfflinePermissions(
  user: { id: string; company_id?: string | null; role: string },
  permissions: string[]
): void {
  try {
    localStorage.setItem(
      `${PERMS_STORAGE_PREFIX}${user.id}_${user.company_id || ''}_${user.role}`,
      JSON.stringify(permissions)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflinePermissions(
  user: { id: string; company_id?: string | null; role: string } | null | undefined
): string[] | null {
  if (!user?.id) return null;
  try {
    const raw = localStorage.getItem(`${PERMS_STORAGE_PREFIX}${user.id}_${user.company_id || ''}_${user.role}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function enqueueOfflineMutation(
  method: SyncMethod,
  endpoint: string,
  body?: unknown,
  label?: string
): Promise<OutboxMutation> {
  const scope = getCurrentScopeKey();
  if (!scope) {
    throw new Error('Sign in required to save changes offline');
  }
  const existing = await listOutboxItems(scope);
  if (existing.length >= 100) {
    throw new Error('Offline sync queue is full (100 items). Reconnect to sync pending changes.');
  }

  const now = Date.now();
  const id = `${now}-${crypto.randomUUID()}`;
  const item: OutboxMutation = {
    id,
    scope,
    seq: now,
    method,
    endpoint,
    body,
    label: label || describeMutation(method, endpoint),
    idempotencyKey: crypto.randomUUID(),
    createdAt: now,
    status: 'PENDING',
    retries: 0,
  };
  await idbRequest(OUTBOX_STORE, 'readwrite', (store) => store.put(item));
  dispatchQueueChanged();
  return item;
}

export async function listOutboxItems(explicitScope?: string | null): Promise<OutboxMutation[]> {
  const scope = explicitScope ?? getCurrentScopeKey();
  if (!scope) return [];
  try {
    const all = await idbRequest<OutboxMutation[]>(OUTBOX_STORE, 'readonly', (store) =>
      store.index('by_scope').getAll(scope)
    );
    return (all || []).sort((a, b) => a.seq - b.seq || a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function discardOutboxItem(id: string): Promise<void> {
  const scope = getCurrentScopeKey();
  if (!scope) return;
  const existing = await idbRequest<OutboxMutation | undefined>(OUTBOX_STORE, 'readonly', (store) => store.get(id));
  if (!existing || existing.scope !== scope) return;
  await idbRequest(OUTBOX_STORE, 'readwrite', (store) => store.delete(id));
  dispatchQueueChanged();
}

export async function retryOutboxItem(id: string): Promise<void> {
  const scope = getCurrentScopeKey();
  if (!scope) return;
  const existing = await idbRequest<OutboxMutation | undefined>(OUTBOX_STORE, 'readonly', (store) => store.get(id));
  if (!existing || existing.scope !== scope) return;
  await idbRequest(OUTBOX_STORE, 'readwrite', (store) =>
    store.put({ ...existing, status: 'PENDING', lastError: undefined })
  );
  dispatchQueueChanged();
}

export async function clearAllOfflineData(): Promise<void> {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(LICENSE_STORAGE_PREFIX) || k.startsWith(PERMS_STORAGE_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore localStorage cleanup errors
  }

  if (typeof indexedDB !== 'undefined') {
    try {
      await Promise.all([
        idbRequest(KV_STORE, 'readwrite', (store) => store.clear()),
        idbRequest(OUTBOX_STORE, 'readwrite', (store) => store.clear()),
      ]);
    } catch {
      // Ignore if DB not initialized
    }
  }
  dispatchQueueChanged();
}

export interface SyncExecutor {
  verifyLicense: () => Promise<boolean>;
  replay: (item: OutboxMutation) => Promise<void>;
  onSynced?: () => void;
}

export async function syncOfflineOutbox(
  executor: SyncExecutor,
  options?: { includeFailed?: boolean }
): Promise<{ synced: number; failed: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    const scope = getCurrentScopeKey();
    if (!scope) return { synced: 0, failed: 0 };

    const items = await listOutboxItems(scope);
    const targets = items.filter((item) =>
      options?.includeFailed ? true : item.status === 'PENDING'
    );
    if (targets.length === 0) return { synced: 0, failed: 0 };

    const activeOk = await executor.verifyLicense().catch(() => false);
    if (!activeOk) return { synced: 0, failed: 0 };

    let synced = 0;
    let failed = 0;

    for (const item of targets) {
      if (getCurrentScopeKey() !== scope) break;
      try {
        await executor.replay(item);
        await idbRequest(OUTBOX_STORE, 'readwrite', (store) => store.delete(item.id));
        synced++;
      } catch (err: any) {
        const status = typeof err?.status === 'number' ? err.status : 0;
        const msg = err?.message || 'Sync failed';
        // Stop on offline / 5xx transient server failure so later items stay ordered
        if (status === 0 || status >= 500 || err instanceof TypeError) {
          break;
        }
        // Auth or billing failure stops queue safely
        if (status === 401 || status === 402) {
          break;
        }
        // Deterministic 4xx (validation / conflict): mark FAILED so user can inspect/discard
        failed++;
        await idbRequest(OUTBOX_STORE, 'readwrite', (store) =>
          store.put({
            ...item,
            status: 'FAILED',
            retries: item.retries + 1,
            lastError: msg,
          } satisfies OutboxMutation)
        );
      }
    }

    if (synced > 0) {
      executor.onSynced?.();
      window.dispatchEvent(new Event(OFFLINE_SYNCED_EVENT));
    }
    if (synced > 0 || failed > 0) {
      dispatchQueueChanged();
    }
    return { synced, failed };
  })();

  try {
    return await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}
