// Ayogya Service Worker
const CACHE_NAME = 'ayogya-v3';
const STATIC_ASSETS = [
  '/',
  '/app',
  '/manifest.json',
  '/favicon.svg',
  '/aayogya-logo.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('PWA Precache warning:', err);
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key.startsWith('ayogya-') && key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // Patient API responses and agent tokens are user-specific. Always fetch
  // them from the network and never put them in the shared service-worker cache.
  const { pathname, origin, searchParams } = new URL(event.request.url);
  // Dev bundles reuse URLs between edits. A cached bundle paired with fresh
  // HTML hydrates using a different component version. Let Next.js manage its
  // own assets and route payloads, including prefetch and HMR requests.
  if (origin !== self.location.origin || pathname.startsWith('/_next/') ||
      searchParams.has('_rsc') || event.request.headers.get('RSC') === '1') return;
  if (pathname === '/api' || pathname.startsWith('/api/') ||
      pathname === '/agent' || pathname.startsWith('/agent/')) {
    event.respondWith(fetch(event.request));
    return;
  }

  // Stale-while-revalidate for static assets, network-first with cache fallback for navigation
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          const fallback = await caches.match('/app') || await caches.match('/');
          return fallback;
        })
    );
    return;
  }

  // Only explicitly listed public assets use stale-while-revalidate.
  // Other fetches may contain dynamic data or framework route responses.
  if (!STATIC_ASSETS.includes(pathname) || pathname === '/' || pathname === '/app') return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
