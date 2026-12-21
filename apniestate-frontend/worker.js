// Vite supplies the fingerprinted entry & route shell. Never cache /api or authenticated responses here.
const CACHE = "apni-shell-__VERSION__";
const files = __FILES__;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(files.map((file) => new Request(file, { cache: "reload", credentials: "omit" })))
    )
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "activate") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("apni-shell-") && name !== CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })()
  );
});

async function fetchNavigationWithTimeout(req) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(req, { signal: controller.signal });
    clearTimeout(timer);
    return res;
  } catch {
    clearTimeout(timer);
    const cached = await (await caches.open(CACHE)).match("/index.html");
    if (cached) return cached;
    return fetch(req);
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api") || req.headers.has("Authorization")) {
    return;
  }
  if (req.mode === "navigate") {
    event.respondWith(fetchNavigationWithTimeout(req));
    return;
  }
  if (url.search) return;
  const isPrecached = files.includes(url.pathname);
  const isStaticAsset =
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/branding/") ||
    url.pathname.startsWith("/images/");
  if (!isPrecached && !isStaticAsset) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(url.pathname);
      if (cached) return cached;
      const res = await fetch(req);
      if (res && res.ok && res.type === "basic") {
        cache.put(url.pathname, res.clone()).catch(() => {});
      }
      return res;
    })()
  );
});
