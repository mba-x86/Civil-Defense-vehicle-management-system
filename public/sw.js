/* Minimal service worker: makes the app installable and shows an offline page.
   It deliberately caches NO pages or data: every screen is private and per-user,
   so nothing sensitive is ever stored on the device. Only static assets are cached. */
// v2: a new version makes every browser drop the old cache (v1 served stale app code after updates: see below).
const VERSION = 'v2';
const STATIC = `static-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(STATIC).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== STATIC).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }
  // App code and icons: network first, the cached copy only when offline. (Cache-first served an OLD version of a page after
  // an update whenever a file kept its name, e.g. on the development server, where names do not change with the content.)
  // In production this costs nothing: unchanged files still come from the browser's own HTTP cache.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) { const copy = res.clone(); caches.open(STATIC).then(c => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req).then(hit => hit ?? Response.error())),
    );
  }
});
