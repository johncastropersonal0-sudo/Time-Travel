/* Offline and instant repeat visits. Pages: network first, falling back to the cache. Everything else (pictures, scripts, the game's files under play/): cache first, filled as it is used, so the game works offline after one visit. Bump VERSION to drop old files. */
const VERSION = 'v1', CACHE = 'tt-' + VERSION;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', 'css/site.css', 'css/motion.css', 'css/typo.css', 'favicon.svg'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin || r.headers.has('range')) return;
  const page = r.mode === 'navigate' || (r.headers.get('accept') || '').includes('text/html');
  e.respondWith(page
    ? fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then((k) => k.put(r, c)); } return res; }).catch(() => caches.match(r).then((m) => m || caches.match('./')))
    : caches.match(r).then((m) => m || fetch(r).then((res) => { if (res.ok && res.status === 200) { const c = res.clone(); caches.open(CACHE).then((k) => k.put(r, c)); } return res; })));
});
