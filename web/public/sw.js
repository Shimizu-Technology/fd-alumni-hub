const SHELL_CACHE = 'fd-alumni-hub-shell-v3';
const API_CACHE = 'fd-alumni-hub-api-v1';
const ALLOWED_CACHES = new Set([SHELL_CACHE, API_CACHE]);
const OFFLINE_URL = '/offline.html';
const CORE_ASSETS = ['/', OFFLINE_URL, '/manifest.json', '/favicon.svg', '/icon-192.png', '/icon-512.png'];

const PUBLIC_API_PATTERN = /^\/api\/v1\/public\/(site-mode|home|today|schedule|standings|tournaments)(?:\/|$)/;
const STATIC_ASSET_EXTENSIONS = /\.(?:js|mjs|css|woff2?|ttf|otf|svg|png|jpe?g|webp|ico|json)$/i;
const STATIC_DESTINATIONS = new Set(['script', 'style', 'font', 'image']);

function hasAuthorizationHeader(request) {
  return Boolean(request.headers && request.headers.has('authorization'));
}

function isAllowlistedPublicApi(url) {
  return PUBLIC_API_PATTERN.test(url.pathname);
}

function isSameOriginStaticAsset(request, url) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/api/')) return false;
  if (url.pathname.startsWith('/assets/')) return true;
  if (request.destination && STATIC_DESTINATIONS.has(request.destination)) return true;
  return STATIC_ASSET_EXTENSIONS.test(url.pathname);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(CORE_ASSETS.map((asset) => cache.add(asset).catch(() => undefined))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => !ALLOWED_CACHES.has(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (hasAuthorizationHeader(request)) return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never cache admin, authenticated, or non-allowlisted API paths.
  if (url.pathname.startsWith('/api/')) {
    if (!isAllowlistedPublicApi(url)) return;

    event.respondWith((async () => {
      const cache = await caches.open(API_CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok && response.type !== 'opaque') {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        return new Response(JSON.stringify({ error: 'Offline' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    })());
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok && url.origin === self.location.origin && url.pathname !== OFFLINE_URL) {
          const contentType = response.headers?.get?.('content-type') || '';
          if (!contentType || contentType.includes('text/html')) {
            await cache.put('/', response.clone());
          }
        }
        return response;
      } catch {
        const shell = await caches.match('/');
        if (shell) return shell;
        const offline = await caches.match(OFFLINE_URL);
        if (offline) return offline;
        return new Response('Offline', { status: 503 });
      }
    })());
    return;
  }

  if (isSameOriginStaticAsset(request, url)) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(request);
      const networkPromise = fetch(request).then(async (response) => {
        if (response && response.ok && response.type !== 'opaque') {
          await cache.put(request, response.clone());
        }
        return response;
      });

      if (cached) {
        event.waitUntil(networkPromise.catch(() => undefined));
        return cached;
      }

      try {
        return await networkPromise;
      } catch {
        return new Response('Offline', { status: 503 });
      }
    })());
  }
});
