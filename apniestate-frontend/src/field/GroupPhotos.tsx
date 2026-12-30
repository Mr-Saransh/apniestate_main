import { useEffect, useState } from "react";
import { Camera, Clock, Download, MapPin, ShieldCheck, AlertTriangle, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiClient } from "@/api/client";
import { submitField } from "./offline";
import { locate, type Reading } from "./location";

type Evidence = {
  id: string;
  kind: string;
  review: boolean;
  result: string;
  captured_at: string;
  received_at: string;
  expires_at: string;
  reason?: string;
  accuracy: number | null;
  distance_m: number | null;
  latitude: number | null;
  longitude: number | null;
};

type List = { days: number; items: Evidence[] };
type Draft = { photo: File; kind: string; reading: Reading; submission_id: string };
export const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

function Preview({ photo }: { photo: Blob }) {
  const [url, set] = useState("");
  useEffect(() => {
    const src = URL.createObjectURL(photo);
    set(src);
    return () => URL.revokeObjectURL(src);
  }, [photo]);
  return url ? <img src={url} className="max-w-full max-h-72 rounded-xl object-contain" alt="Labour group" /> : null;
}

export default function GroupPhotos({
  site,
  date,
  entries,
  busy,
  setBusy,
  offline = false,
}: {
  offline?: boolean;
  site: string;
  date: string;
  entries: unknown[];
  busy: boolean;
  setBusy: (b: boolean) => void;
}) {
  const { user } = useAuth();
  const [list, show] = useState<List>();
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [draft, set] = useState<Draft>();
  const [lightboxItem, setLightboxItem] = useState<Evidence | null>(null);
  const [message, say] = useState("");
  const [reload, refresh] = useState(0);

  const eligible = ["ADMIN", "BUILDER", "SITE_SUPERVISOR"].includes(user?.role || "");

  useEffect(() => {
    if (!eligible) return;
    if (offline) {
      show({ items: [], days: 0 });
      return;
    }
    let valid = true;
    apiClient
      .get<List>("/labour-logs/evidence?site_id=" + encodeURIComponent(site) + "&date=" + date, {
        noCache: true,
      })
      .then(({ data }) => {
        if (valid) show(data);
      })
      .catch(() => {
        if (valid) say("Could not load photographs.");
      });
    return () => {
      valid = false;
    };
  }, [site, date, reload, eligible, offline]);

  // Automatically load structured thumbnails so Admin sees images immediately without a wall of text
  useEffect(() => {
    if (offline || !list?.items?.length) {
      setThumbs({});
      return;
    }
    let cancelled = false;
    const urls: string[] = [];

    (async () => {
      const next: Record<string, string> = {};
      await Promise.all(
        list.items.map(async (item) => {
          if (new Date(item.expires_at).getTime() <= Date.now()) return;
          try {
            const blob = await apiClient.privateImage("/labour-logs/evidence/" + item.id);
            const obj = URL.createObjectURL(blob);
            urls.push(obj);
            next[item.id] = obj;
          } catch {
            /* skip */
          }
        })
      );
      if (!cancelled) {
        setThumbs(next);
      } else {
        urls.forEach((u) => URL.revokeObjectURL(u));
      }
    })();

    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [list, offline]);

  if (!eligible) return null;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    say("Please wait...");
    try {
      await fn();
    } catch (e) {
      say(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function prepare(file: File, kind: string) {
    void run(async () => {
      const isImg =
        file.type.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif|heic|heif|bmp)$/i.test(file.name);
      if (!isImg || file.size > 25000000) throw Error("Select an image up to 25 MB.");
      const [reading, { default: compress }] = await Promise.all([
        locate(),
        import("browser-image-compression"),
      ]);
      const photo = await compress(file, {
        fileType: "image/jpeg",
        maxSizeMB: 0.38,
        maxWidthOrHeight: 1920,
        useWebWorker: false,
        initialQuality: 0.84,
        preserveExif: false,
      });
      if (photo.size > 1200000) throw Error("Try another photograph.");
      set({ photo, kind, reading, submission_id: crypto.randomUUID() });
      say("");
    });
  }

  function send(item: Draft) {
    void run(async () => {
      const { photo, ...evidence } = item;
      const result = await submitField(user!, {
        endpoint: "/labour-logs",
        payload: { site_id: site, date, entries, evidence },
        photo,
      });
      say(result === "Saved" ? "Register and photograph saved." : result);
      set(undefined);
      if (result === "Saved") refresh((n) => n + 1);
    });
  }

  const canCapture =
    Boolean(list) && user?.role === "SITE_SUPERVISOR" && date === today() && !draft;

  // Hide empty card cleanly for Admin/Builder if no photos on that single date, keeping Register clean
  if (!canCapture && !draft && list && list.items.length === 0 && !message) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-border bg-white p-3.5 space-y-3 shadow-2xs text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Camera size={15} className="text-[#2648E7]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Labour Photos ({list?.items?.length || 0})
          </h3>
        </div>
        {list && list.days > 0 && (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
            {list.days}d retention
          </span>
        )}
      </div>

      {list && list.items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {list.items.map((item) => {
            const thumb = thumbs[item.id];
            const expired = +new Date(item.expires_at) <= Date.now();
            const onSite = !item.review && item.result === "ON_SITE";
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50/70"
              >
                {expired ? (
                  <div className="h-36 flex items-center justify-center bg-slate-100 text-xs text-slate-500">
                    Photo expired
                  </div>
                ) : thumb ? (
                  <button
                    type="button"
                    onClick={() => setLightboxItem(item)}
                    className="relative w-full h-40 block overflow-hidden bg-slate-200 cursor-pointer group"
                  >
                    <img
                      src={thumb}
                      alt={`${item.kind} group`}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-bold uppercase">
                      {item.kind}
                    </span>
                    <span
                      className={`absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        onSite
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {onSite ? <ShieldCheck size={11} /> : <AlertTriangle size={11} />}
                      {onSite ? "On Site" : item.result.replace(/_/g, " ")}
                    </span>
                  </button>
                ) : (
                  <div className="h-40 flex items-center justify-center bg-slate-100 text-xs text-slate-400">
                    Loading photo...
                  </div>
                )}

                <div className="px-3 py-2 bg-white border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-700 font-medium min-w-0">
                    <Clock size={12} className="text-[#2648E7] shrink-0" />
                    <span>
                      {new Date(item.captured_at).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {item.distance_m != null && (
                      <span className="text-slate-500 text-[11px] inline-flex items-center gap-0.5 truncate">
                        · <MapPin size={10} /> {Math.round(item.distance_m)}m
                      </span>
                    )}
                  </div>
                  {thumb && (
                    <a
                      href={thumb}
                      download={`labour_${item.kind.toLowerCase()}_${date}.jpg`}
                      className="p-1 text-slate-500 hover:text-[#2648E7] rounded"
                      title="Download"
                    >
                      <Download size={13} />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canCapture && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {["MORNING", "EVENING"]
              .filter((k) => !list!.items.some((e) => e.kind === k))
              .map((kind) => (
                <label
                  key={kind}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-[#2648E7] cursor-pointer hover:bg-blue-100/70"
                >
                  <Camera size={14} />
                  <span>Take {kind.toLowerCase()} photo</span>
                  <input
                    className="sr-only"
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) prepare(file, kind);
                      e.target.value = "";
                    }}
                  />
                </label>
              ))}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Includes one GPS check; notify crew before capturing.
          </p>
        </div>
      )}

      {draft && (
        <div className="space-y-2.5 pt-2 border-t border-border">
          <Preview photo={draft.photo} />
          <p className="text-xs text-slate-600">
            {draft.reading.position
              ? `GPS accuracy +/- ${Math.round(draft.reading.position.accuracy)} m`
              : `${draft.reading.reason} · Flagged for review`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-xl bg-[#2648E7] text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
              disabled={busy}
              onClick={() => send(draft)}
            >
              Save {draft.kind.toLowerCase()} attendance & photo
            </button>
            <button
              type="button"
              className="rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
              disabled={busy}
              onClick={() => set(undefined)}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {message && (
        <p role="status" className="text-xs font-medium text-slate-600">
          {message}
        </p>
      )}

      {lightboxItem && thumbs[lightboxItem.id] && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="w-full max-w-3xl flex items-center justify-between text-white mb-2"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs font-bold">
              {lightboxItem.kind} · {new Date(lightboxItem.captured_at).toLocaleString()}
              {lightboxItem.distance_m != null
                ? ` · ${Math.round(lightboxItem.distance_m)}m from site`
                : ""}
            </span>
            <button
              type="button"
              onClick={() => setLightboxItem(null)}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
          <img
            src={thumbs[lightboxItem.id]}
            alt="Full view"
            className="max-h-[80vh] max-w-full rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </section>
  );
}
