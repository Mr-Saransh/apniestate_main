// Vite supplies the fingerprinted entry graph. No API, image, map or third-party responses.
const CACHE = "apni-shell-__VERSION__";
const files = __FILES__;
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(files.map(file=>
    new Request(file,{cache:"reload",credentials:"omit"})))));
});
self.addEventListener("message",event=>{
  if(event.data==="activate")event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys()) if(name.startsWith("apni-shell-")&&name!==CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const req=event.request;
  const url=new URL(req.url);
  if(req.method!=="GET"||url.origin!==location.origin||url.pathname.startsWith("/api")||req.headers.has("Authorization"))return;
  if(req.mode==="navigate"){
    event.respondWith(fetch(req).catch(async()=> (await caches.open(CACHE)).match("/index.html")));
    return;
  }
  if(url.search||!files.includes(url.pathname))return;
  event.respondWith((async()=> (await (await caches.open(CACHE)).match(url.pathname))||fetch(req))());
});
