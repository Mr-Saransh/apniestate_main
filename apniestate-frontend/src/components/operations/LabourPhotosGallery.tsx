import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Calendar,
  MapPin,
  Users,
  RefreshCw,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  Clock,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { apiClient } from '@/api/client';
import { useProject } from '@/context/ProjectContext';

interface LabourEvidenceRow {
  id: string;
  project_id: string;
  site_id: string;
  site_name: string;
  date: string;
  date_key: string;
  kind: string;
  result: string;
  review: boolean;
  captured_at: string;
  received_at: string;
  latitude: number | null;
  longitude: number | null;
  distance_m: number | null;
  accuracy: number | null;
  reason?: string;
  expires_at: string;
  workers_summary?: { present: number; halfDay: number; otHours: number } | null;
  blobUrl?: string;
}

function formatDayLabel(dateKey: string) {
  try {
    return new Date(`${dateKey}T12:00:00`).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateKey;
  }
}

function formatClock(raw: string) {
  try {
    return new Date(raw).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function statusPill(result: string, review: boolean) {
  if (!review && result === 'ON_SITE') {
    return {
      label: 'On Site',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Icon: ShieldCheck,
    };
  }
  return {
    label: result.replace(/_/g, ' '),
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: AlertTriangle,
  };
}

export default function LabourPhotosGallery() {
  const { activeProject, activeProjectId } = useProject();
  const [siteFilter, setSiteFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [items, setItems] = useState<LabourEvidenceRow[]>([]);
  const [retentionDays, setRetentionDays] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const loadEvidence = useCallback(async () => {
    if (!activeProjectId) {
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const createdUrls: string[] = [];

    try {
      const qs = new URLSearchParams({ project_id: activeProjectId });
      if (siteFilter !== 'ALL') qs.set('site_id', siteFilter);
      if (dateFilter) qs.set('date', dateFilter);

      const res = await apiClient.get<{ days: number; items: LabourEvidenceRow[] }>(
        `/labour-logs/evidence?${qs.toString()}`,
        { noCache: true }
      );
      const rawItems = res.data?.items || [];
      setRetentionDays(res.data?.days || 0);

      const hydrated = await Promise.all(
        rawItems.map(async (item) => {
          if (new Date(item.expires_at).getTime() <= Date.now()) {
            return item;
          }
          try {
            const blob = await apiClient.privateImage(`/labour-logs/evidence/${item.id}`);
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);
            return { ...item, blobUrl: url };
          } catch {
            return item;
          }
        })
      );

      setItems((prev) => {
        prev.forEach((p) => {
          if (p.blobUrl) URL.revokeObjectURL(p.blobUrl);
        });
        return hydrated;
      });
    } catch (err: any) {
      setError(err?.message || 'Could not load labour photos.');
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    } finally {
      setLoading(false);
    }
  }, [activeProjectId, siteFilter, dateFilter]);

  useEffect(() => {
    void loadEvidence();
    return () => {
      setItems((prev) => {
        prev.forEach((p) => {
          if (p.blobUrl) URL.revokeObjectURL(p.blobUrl);
        });
        return [];
      });
    };
  }, [loadEvidence]);

  // Group chronologically by (date_key + site_id)
  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        dateKey: string;
        siteId: string;
        siteName: string;
        workersSummary?: { present: number; halfDay: number; otHours: number } | null;
        photos: LabourEvidenceRow[];
      }
    >();

    for (const item of items) {
      const key = `${item.date_key}__${item.site_id}`;
      let grp = map.get(key);
      if (!grp) {
        grp = {
          key,
          dateKey: item.date_key,
          siteId: item.site_id,
          siteName: item.site_name || 'Site',
          workersSummary: item.workers_summary,
          photos: [],
        };
        map.set(key, grp);
      }
      grp.photos.push(item);
    }

    return Array.from(map.values());
  }, [items]);

  const lightboxPhotos = useMemo(() => items.filter((i) => Boolean(i.blobUrl)), [items]);

  const handleDownload = (item: LabourEvidenceRow) => {
    if (!item.blobUrl) return;
    const a = document.createElement('a');
    a.href = item.blobUrl;
    a.download = `labour_${item.site_name.replace(/\s+/g, '_')}_${item.date_key}_${item.kind.toLowerCase()}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  if (!activeProjectId) {
    return (
      <div className="max-w-4xl mx-auto p-6 text-center text-sm text-muted-foreground">
        Select a project from the top bar to view labour attendance photos.
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-5 space-y-4 pb-20">
      {/* Compact Filter Bar */}
      <div className="bg-white border border-border rounded-2xl p-3 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-foreground mr-1">
            <Camera size={15} className="text-[#2648E7]" />
            <span>Labour Photos</span>
            {retentionDays > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                {retentionDays}d retention
              </span>
            )}
          </div>

          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 border border-border rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:border-[#2648E7]"
          >
            <option value="ALL">All Sites</option>
            {(activeProject?.sites || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 bg-slate-50 border border-border rounded-xl px-2.5 py-1">
            <Calendar size={13} className="text-[#2648E7]" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="text-xs font-semibold bg-transparent text-foreground focus:outline-none cursor-pointer"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
                title="Clear date filter"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadEvidence()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-border text-xs font-bold text-foreground cursor-pointer"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin text-[#2648E7]' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Content */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-52 rounded-2xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center text-xs font-semibold text-rose-700">
          {error}
        </div>
      ) : groups.length === 0 ? (
        <div className="bg-white border border-border rounded-2xl p-10 text-center space-y-2">
          <Camera size={32} className="mx-auto text-slate-300" />
          <p className="text-sm font-bold text-foreground">No labour photos found</p>
          <p className="text-xs text-muted-foreground">
            {dateFilter || siteFilter !== 'ALL'
              ? 'Try clearing site or date filters.'
              : 'Morning and evening group photos uploaded from site attendance will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((grp) => (
            <div key={grp.key} className="bg-white border border-border rounded-2xl p-4 shadow-2xs space-y-3">
              {/* Structured Group Header: Date + Site + Headcount */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border/70">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-foreground">{formatDayLabel(grp.dateKey)}</span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2648E7] text-[11px] font-bold">
                    <MapPin size={11} />
                    {grp.siteName}
                  </span>
                  {grp.workersSummary && (grp.workersSummary.present > 0 || grp.workersSummary.halfDay > 0) && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                      <Users size={11} />
                      {grp.workersSummary.present} Present
                      {grp.workersSummary.halfDay > 0 ? ` · ${grp.workersSummary.halfDay} Half` : ''}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold text-muted-foreground">
                  {grp.photos.length} photo{grp.photos.length > 1 ? 's' : ''}
                </span>
              </div>

              {/* Structured Shift Photo Grid (Morning / Evening side-by-side) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {grp.photos.map((item) => {
                  const pill = statusPill(item.result, item.review);
                  const StatusIcon = pill.Icon;
                  const expired = new Date(item.expires_at).getTime() <= Date.now();
                  const lbIndex = lightboxPhotos.findIndex((p) => p.id === item.id);

                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden flex flex-col"
                    >
                      {expired ? (
                        <div className="h-44 flex items-center justify-center bg-slate-100 text-xs font-medium text-slate-500">
                          Retention expired
                        </div>
                      ) : item.blobUrl ? (
                        <button
                          type="button"
                          onClick={() => lbIndex >= 0 && setLightboxIdx(lbIndex)}
                          className="relative group w-full h-44 bg-slate-200 overflow-hidden cursor-pointer block"
                        >
                          <img
                            src={item.blobUrl}
                            alt={`${item.kind} group`}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                          />
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-bold tracking-wider uppercase backdrop-blur-xs">
                            {item.kind}
                          </span>
                          <span
                            className={`absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold shadow-2xs ${pill.cls}`}
                          >
                            <StatusIcon size={11} />
                            {pill.label}
                          </span>
                        </button>
                      ) : (
                        <div className="h-44 flex items-center justify-center bg-slate-100 text-xs text-slate-500">
                          Image unavailable
                        </div>
                      )}

                      <div className="p-2.5 flex items-center justify-between gap-2 text-xs bg-white border-t border-slate-100">
                        <div className="flex items-center gap-2 text-slate-600 min-w-0">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-800 shrink-0">
                            <Clock size={12} className="text-[#2648E7]" />
                            {formatClock(item.captured_at)}
                          </span>
                          {item.distance_m != null && (
                            <span className="truncate text-[11px] text-slate-500">
                              · {Math.round(item.distance_m)}m from site
                            </span>
                          )}
                        </div>
                        {item.blobUrl && (
                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#2648E7] hover:bg-blue-50 cursor-pointer shrink-0"
                            title="Download photo"
                          >
                            <Download size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox Viewer */}
      {lightboxIdx !== null && lightboxPhotos[lightboxIdx] && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxIdx(null)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between text-white mb-3 gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">
                {lightboxPhotos[lightboxIdx].site_name} · {lightboxPhotos[lightboxIdx].kind} Group Photo
              </p>
              <p className="text-xs text-slate-300">
                {formatDayLabel(lightboxPhotos[lightboxIdx].date_key)} at{' '}
                {formatClock(lightboxPhotos[lightboxIdx].captured_at)}
                {lightboxPhotos[lightboxIdx].distance_m != null
                  ? ` · ${Math.round(lightboxPhotos[lightboxIdx].distance_m!)}m from site`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleDownload(lightboxPhotos[lightboxIdx])}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={14} /> Download
              </button>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div
            className="relative w-full max-w-4xl flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {lightboxIdx > 0 && (
              <button
                type="button"
                onClick={() => setLightboxIdx(lightboxIdx - 1)}
                className="absolute left-2 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
              >
                <ChevronLeft size={20} />
              </button>
            )}
            <img
              src={lightboxPhotos[lightboxIdx].blobUrl}
              alt="Labour photo full view"
              className="max-h-[75vh] max-w-full rounded-2xl object-contain shadow-2xl"
            />
            {lightboxIdx < lightboxPhotos.length - 1 && (
              <button
                type="button"
                onClick={() => setLightboxIdx(lightboxIdx + 1)}
                className="absolute right-2 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
              >
                <ChevronRight size={20} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
