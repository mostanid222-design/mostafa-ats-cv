const CACHE_NAME = 'mostafa-ats-cv-v24';
const CORE_ASSETS = ['./index.html', './ngo.html', './admin.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(
        CORE_ASSETS.map((asset) =>
          fetch(asset, { cache: 'reload' })
            .then((resp) => { if (resp && resp.ok) return cache.put(asset, resp); })
            .catch(() => {})
        )
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Never cache live Firebase / Google Sheets / Weather APIs
  if (url.hostname.includes('firebaseio.com') || url.hostname.includes('open-meteo.com') || url.hostname.includes('docs.google.com')) return;

  // Navigation requests: serve cached shell instantaneously when offline, update in background when online
  if (event.request.mode === 'navigate') {
    const target = url.pathname.endsWith('ngo.html') ? './ngo.html'
      : url.pathname.endsWith('admin.html') ? './admin.html'
      : './index.html';
    event.respondWith(
      caches.match(target, { ignoreSearch: true }).then((cached) => {
        const net = fetch(event.request).then((resp) => {
          if (resp && resp.status === 200) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(target, copy)).catch(() => {});
          }
          return resp;
        }).catch(() => null);
        return cached || net.then((r) => r || caches.match('./index.html'));
      })
    );
    return;
  }

  // Static & CDN assets: cache-first with background refresh
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const net = fetch(event.request).then((resp) => {
        if (resp && (resp.status === 200 || resp.type === 'opaque')) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, copy)).catch(() => {});
        }
        return resp;
      }).catch(() => null);
      return cached || net.then((r) => r || new Response('', { status: 503, statusText: 'Offline' }));
    })
  );
});
