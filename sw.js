const CACHE_NAME = 'mostafa-ats-cv-v27';
const REQUIRED_FILES = ['index.html'];
const OPTIONAL_FILES = ['ngo.html', 'admin.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];
const EXTERNAL_OPTIONAL = [];

function scopeUrl(rel) {
  return new URL(rel, self.registration.scope).href;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // 1) Guarantee primary pages are cached (if offline/failed, abort install so old working cache is NOT wiped)
    for (const rel of REQUIRED_FILES) {
      const u = scopeUrl(rel);
      const resp = await fetch(u);
      if (!resp || !resp.ok) throw new Error('Failed to cache ' + rel);
      await cache.put(u, resp.clone());
    }
    // Also alias root scope URL -> index.html so both "/" and "/index.html" always match offline
    const idxResp = await cache.match(scopeUrl('index.html'));
    if (idxResp) {
      await cache.put(scopeUrl('./'), idxResp.clone());
    }
    // 2) Best-effort cache secondary local assets
    await Promise.allSettled(OPTIONAL_FILES.map(async (rel) => {
      const u = scopeUrl(rel);
      const r = await fetch(u);
      if (r && r.ok) await cache.put(u, r.clone());
    }));
    // 3) Best-effort cache CDN scripts/fonts for offline styling
    await Promise.allSettled(EXTERNAL_OPTIONAL.map(async (u) => {
      const r = await fetch(u, { mode: 'no-cors' });
      if (r) await cache.put(u, r.clone());
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Never intercept live APIs
  if (
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('firebasedatabase.app') ||
    url.hostname.includes('open-meteo.com') ||
    url.hostname.includes('openalex.org') ||
    url.hostname.includes('docs.google.com')
  ) {
    return;
  }

  // Navigation requests (HTML pages): Cache-First for instant 100% offline opening + background update
  if (event.request.mode === 'navigate' || (event.request.headers.get('accept') || '').includes('text/html')) {
    const relTarget = url.pathname.endsWith('ngo.html')
      ? 'ngo.html'
      : url.pathname.endsWith('admin.html')
      ? 'admin.html'
      : 'index.html';
    const targetUrl = scopeUrl(relTarget);

    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached =
        (await cache.match(event.request, { ignoreSearch: true })) ||
        (await cache.match(targetUrl)) ||
        (await cache.match(scopeUrl('index.html'))) ||
        (await cache.match(scopeUrl('./')));

      const netPromise = fetch(event.request).then((resp) => {
        if (resp && resp.status === 200) {
          cache.put(targetUrl, resp.clone()).catch(() => {});
          if (relTarget === 'index.html') cache.put(scopeUrl('./'), resp.clone()).catch(() => {});
        }
        return resp;
      }).catch(() => null);

      if (cached) {
        event.waitUntil(netPromise);
        return cached;
      }
      const netResp = await netPromise;
      if (netResp) return netResp;
      return (await caches.match(scopeUrl('index.html'))) || new Response('Offline', { status: 503 });
    })());
    return;
  }

  // Other assets (JS, CSS, icons, CDN): Cache-First with background refresh
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = (await cache.match(event.request, { ignoreSearch: true })) || (await caches.match(event.request, { ignoreSearch: true }));
    const netPromise = fetch(event.request).then((resp) => {
      if (resp && (resp.status === 200 || resp.type === 'opaque')) {
        cache.put(event.request, resp.clone()).catch(() => {});
      }
      return resp;
    }).catch(() => null);

    if (cached) {
      event.waitUntil(netPromise);
      return cached;
    }
    const netResp = await netPromise;
    return netResp || new Response('', { status: 503, statusText: 'Offline' });
  })());
});
