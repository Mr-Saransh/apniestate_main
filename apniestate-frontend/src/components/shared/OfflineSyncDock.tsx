import { useCallback, useEffect, useState } from 'react';
import { CloudOff, RefreshCw, Trash2, CheckCircle2, AlertCircle, ChevronUp, ChevronDown } from 'lucide-react';
import { apiClient } from '@/api/client';
import {
  discardOutboxItem,
  listOutboxItems,
  OFFLINE_QUEUE_CHANGED_EVENT,
  OFFLINE_SYNCED_EVENT,
  retryOutboxItem,
  type OutboxMutation,
} from '@/lib/offlineSync';

export default function OfflineSyncDock({ offlineMode = false }: { offlineMode?: boolean }) {
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [items, setItems] = useState<OutboxMutation[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [flashMessage, setFlashMessage] = useState('');

  const refreshQueue = useCallback(async () => {
    const list = await listOutboxItems();
    setItems(list);
  }, []);

  const triggerSync = useCallback(
    async (includeFailed = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      setSyncing(true);
      try {
        const res = await apiClient.syncOfflineQueue(includeFailed);
        if (res.synced > 0) {
          setFlashMessage(`Synced ${res.synced} offline change${res.synced > 1 ? 's' : ''}`);
          setTimeout(() => setFlashMessage(''), 4000);
        }
      } finally {
        setSyncing(false);
        void refreshQueue();
      }
    },
    [refreshQueue]
  );

  useEffect(() => {
    void refreshQueue();
    if (navigator.onLine) {
      void triggerSync(false);
    }

    const handleOnline = () => {
      setOnline(true);
      void triggerSync(false);
    };
    const handleOffline = () => {
      setOnline(false);
    };
    const handleFocus = () => {
      if (navigator.onLine) void triggerSync(false);
    };
    const handleQueueChanged = () => void refreshQueue();
    const handleSynced = () => void refreshQueue();

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, handleQueueChanged);
    window.addEventListener(OFFLINE_SYNCED_EVENT, handleSynced);

    const interval = window.setInterval(() => {
      if (navigator.onLine) {
        void listOutboxItems().then((pending) => {
          if (pending.some((p) => p.status === 'PENDING')) {
            void triggerSync(false);
          }
        });
      }
    }, 25000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, handleQueueChanged);
      window.removeEventListener(OFFLINE_SYNCED_EVENT, handleSynced);
      window.clearInterval(interval);
    };
  }, [refreshQueue, triggerSync]);

  const showOffline = !online || offlineMode;
  const failedCount = items.filter((i) => i.status === 'FAILED').length;
  const pendingCount = items.length;

  if (!showOffline && pendingCount === 0 && !flashMessage) {
    return null;
  }

  return (
    <div className="fixed bottom-20 md:bottom-4 right-3 left-3 sm:left-auto sm:w-[380px] z-[950] pointer-events-auto">
      <div className="rounded-2xl border border-slate-200 bg-slate-900 text-white shadow-xl overflow-hidden text-xs">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            {showOffline ? (
              <CloudOff size={15} className="text-amber-400 shrink-0" />
            ) : failedCount > 0 ? (
              <AlertCircle size={15} className="text-rose-400 shrink-0" />
            ) : flashMessage ? (
              <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
            ) : (
              <RefreshCw size={15} className={`text-sky-400 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
            )}
            <div className="truncate font-semibold">
              {showOffline
                ? pendingCount > 0
                  ? `Offline Mode · ${pendingCount} queued`
                  : 'Offline Mode · Cached data active'
                : flashMessage
                  ? flashMessage
                  : `${pendingCount} change${pendingCount === 1 ? '' : 's'} to sync${failedCount > 0 ? ` (${failedCount} need review)` : ''}`}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {pendingCount > 0 && online && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void triggerSync(true)}
                className="px-2.5 py-1 rounded-lg bg-[#2648E7] hover:bg-blue-600 text-white font-semibold disabled:opacity-50"
              >
                {syncing ? 'Syncing...' : 'Sync'}
              </button>
            )}
            {pendingCount > 0 && (
              <button
                type="button"
                aria-label={expanded ? 'Collapse offline queue' : 'Expand offline queue'}
                onClick={() => setExpanded((v) => !v)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300"
              >
                {expanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
              </button>
            )}
          </div>
        </div>

        {expanded && pendingCount > 0 && (
          <div className="border-t border-white/10 max-h-56 overflow-y-auto divide-y divide-white/10 bg-slate-950/60">
            {items.map((item) => (
              <div key={item.id} className="px-3.5 py-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">{item.label}</p>
                  <p className="text-[11px] text-slate-400">
                    {new Date(item.createdAt).toLocaleTimeString()} · {item.method} {item.endpoint.split('?')[0]}
                  </p>
                  {item.lastError && (
                    <p className="text-[11px] text-rose-300 mt-0.5 break-words">{item.lastError}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {item.status === 'FAILED' && online && (
                    <button
                      type="button"
                      onClick={() =>
                        void retryOutboxItem(item.id).then(() => triggerSync(true))
                      }
                      className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-sky-300 font-medium"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Discard queued change"
                    onClick={() => void discardOutboxItem(item.id)}
                    className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-rose-300"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
