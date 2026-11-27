// Generated at build time. Cache-first for the app shell and assets; network fallback.
const CACHE = 'a320pt-358f76364b74';
const FILES = ["./","./assets/Cockpit3D-BalTL6KO.js","./assets/b612-latin-400-normal-CC98FVm_.woff2","./assets/b612-latin-400-normal-JbZ7xwUX.woff","./assets/b612-latin-700-normal-B_Snq1wd.woff","./assets/b612-latin-700-normal-BinQrnoB.woff2","./assets/index-DeWITIeE.css","./assets/index-sfVRKDWU.js","./assets/sim_core_bg-DxeFzHCb.wasm","./assets/worker-BokbRfV_.js","./icon-192.png","./icon-512.png","./index.html","./manifest.webmanifest"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('a320pt-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match('./'))));
});
