/* F1 Newsletter — service worker
   Offline support + caching. Mirrors the server's "show last-known, refresh in
   background" behaviour: API is network-first with a cached fallback so the app
   still opens (with the last fetch) when offline. */

const VERSION      = 'f1nl-v5';
const SHELL_CACHE  = VERSION + '-shell';   // HTML + static assets
const DATA_CACHE   = VERSION + '-data';    // /api/* responses
const OFFLINE_URL  = '/offline.html';

const PRECACHE = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/favicon.png',
];

// ── install ────────────────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

// ── activate: drop caches from older versions ───────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// ── helpers ──────────────────────────────────────────────────────────────────
async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const fresh = await fetch(req);
    if (fresh && fresh.ok) cache.put(req, fresh.clone());
    return fresh;
  } catch (_) {
    const cached = await cache.match(req);
    if (cached) return cached;
    throw _;
  }
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  const fetching = fetch(req)
    .then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; })
    .catch(() => null);
  return cached || fetching || fetch(req);
}

// ── fetch ────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;                          // never touch POST /api/like
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;           // let CDN/analytics/ads pass through

  // Member sign-in, moderation and comments are personal → never cached
  if (/^\/(account|admin|api\/discussion)(\/|$)/.test(url.pathname)) return;

  // API: always try network so we respect the server's 15-min shared cache,
  // but fall back to the last response when offline.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(req, DATA_CACHE));
    return;
  }

  // Page navigations (/, /team/*): network-first, fall back to cached page,
  // then the homepage, then the offline screen.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(SHELL_CACHE);
        if (fresh && fresh.ok) cache.put(req, fresh.clone());
        return fresh;
      } catch (_) {
        const cache = await caches.open(SHELL_CACHE);
        return (await cache.match(req))
          || (await cache.match('/'))
          || (await cache.match(OFFLINE_URL));
      }
    })());
    return;
  }

  // Static assets (css/js/img/fonts): serve fast from cache, refresh in background.
  event.respondWith(staleWhileRevalidate(req, SHELL_CACHE));
});
