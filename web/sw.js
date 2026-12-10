// Offline support: every file of the app is cached when it is installed, so it opens at the table
// with no Wi-Fi. A new version (a new VERSION below, written by tools/build-web.js) replaces the cache.
const VERSION = '__VERSION__';
const FILES = __FILES__;
self.addEventListener('install', (e) => {
  // Straight from the server, not the browser's HTTP cache, so an update never caches old files.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); }
    catch { return (await c.match('./index.html')) || Response.error(); }
  }));
});
