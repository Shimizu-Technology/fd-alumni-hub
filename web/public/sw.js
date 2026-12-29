// Registered as /sw.js?v=5 (src/lib/savedCopy.ts). Raise both numbers together when this file's behavior changes,
// so the page can tell which worker is answering it.
const SHELL_CACHE = 'fd-alumni-hub-shell-v5';
const API_CACHE = 'fd-alumni-hub-api-v2';
const ALLOWED_CACHES = new Set([SHELL_CACHE, API_CACHE]);
const OFFLINE_URL = '/offline.html';
const CORE_STATIC_ASSETS = [OFFLINE_URL, '/manifest.json', '/favicon.svg', '/icon-192.png', '/icon-512.png'];
const NETWORK_TIMEOUT_MS = 5000;
// A slow answer is still worth having: it refreshes the saved copy, or is the answer when nothing is saved.
const API_TIMEOUT_MS = 20000;
// Installing happens behind the page, so a slow phone gets time to finish.
const INSTALL_TIMEOUT_MS = 30000;
const SAVED_COPY_HEADER = 'X-FD-Saved-Copy';
const MAX_API_ENTRIES = 30;

const PUBLIC_API_PATTERN = /^\/api\/v1\/public\/(site-mode|home|today|schedule|standings|tournaments)(?:\/|$)/;
const STATIC_ASSET_EXTENSIONS = /\.(?:js|mjs|css|woff2?|ttf|otf|svg|png|jpe?g|webp|ico|json)$/i;
const STATIC_DESTINATIONS = new Set(['script', 'style', 'font', 'image']);
const SHELL_ASSET_TAG_PATTERN = /<(?:script|link)\b[^>]+(?:src|href)=["'](\/assets\/[^"'?#\s]+(?:\?[^"'\s]*)?)["'][^>]*>/gi;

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

function extractShellAssetUrls(html) {
  const urls = new Set();
  if (typeof html !== 'string' || !html) return [];
  SHELL_ASSET_TAG_PATTERN.lastIndex = 0;
  let match = SHELL_ASSET_TAG_PATTERN.exec(html);
  while (match) {
    urls.add(match[1]);
    match = SHELL_ASSET_TAG_PATTERN.exec(html);
  }
  return Array.from(urls);
}

async function fetchWithTimeout(input, timeoutMs = NETWORK_TIMEOUT_MS) {
  if (typeof AbortController === 'undefined') {
    return fetch(input);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function pruneOldShellAssets(cache, activeAssetPaths) {
  if (!activeAssetPaths.length || typeof cache.keys !== 'function') return;
  const activeSet = new Set(activeAssetPaths.map((path) => new URL(path, self.location.origin).href));
  const keys = await cache.keys();
  await Promise.all(
    keys
      .filter((req) => {
        try {
          const url = new URL(req.url);
          return url.origin === self.location.origin && url.pathname.startsWith('/assets/') && !activeSet.has(url.href);
        } catch {
          return false;
        }
      })
      .map((req) => cache.delete(req))
  );
}

async function cacheShellWithAssets(cache, htmlResponse, options = {}) {
  const { forcePrune = false, timeoutMs = NETWORK_TIMEOUT_MS } = options;
  const html = await htmlResponse.clone().text();
  let previousHtml = null;
  try {
    const previousShell = await cache.match('/');
    if (previousShell) {
      previousHtml = await previousShell.text();
    }
  } catch {
    previousHtml = null;
  }
  const htmlChanged = previousHtml === null || previousHtml !== html;
  const assetPaths = extractShellAssetUrls(html);
  await Promise.all(
    assetPaths.map(async (assetPath) => {
      try {
        const existing = await cache.match(assetPath);
        if (existing) return;
        const assetResponse = await fetchWithTimeout(assetPath, timeoutMs);
        if (assetResponse && assetResponse.ok && assetResponse.type !== 'opaque') {
          await cache.put(assetPath, assetResponse.clone());
        }
      } catch {
        // Checked below: the saved page only changes once everything it needs is here.
      }
    })
  );
  if (!assetPaths.length || !(await hasCompleteShell(cache, htmlResponse))) return false;
  await cache.put('/', htmlResponse.clone());
  if (forcePrune || htmlChanged) {
    await pruneOldShellAssets(cache, assetPaths);
  }
  return true;
}

async function hasCompleteShell(cache, shellResponse) {
  try {
    const html = await shellResponse.clone().text();
    const requiredAssets = extractShellAssetUrls(html);
    for (const assetPath of requiredAssets) {
      const cachedAsset = await cache.match(assetPath);
      if (!cachedAsset) return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function pruneApiCache(cache) {
  if (typeof cache.keys !== 'function') return;
  const keys = await cache.keys();
  if (keys.length <= MAX_API_ENTRIES) return;
  const excess = keys.slice(0, keys.length - MAX_API_ENTRIES);
  await Promise.all(excess.map((req) => cache.delete(req)));
}

/** Says out loud that this answer is an old one, so no page offers a payment link from it. */
function asSavedCopy(cached) {
  const headers = new Headers(cached.headers);
  headers.set(SAVED_COPY_HEADER, '1');
  return new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers });
}

async function answerPublicApi(event, request) {
  const cache = await caches.open(API_CACHE);
  const network = fetchWithTimeout(request, API_TIMEOUT_MS).then(async (response) => {
    if (response && response.ok && response.type !== 'opaque') {
      await cache.put(request, response.clone());
      await pruneApiCache(cache);
    }
    return response;
  }).catch(() => null);
  event.waitUntil(network);

  let timer;
  const quick = await Promise.race([network, new Promise((resolve) => { timer = setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS); })]);
  clearTimeout(timer);
  if (quick) return quick;
  const cached = await cache.match(request);
  if (cached) return asSavedCopy(cached);
  const late = await network;
  if (late) return late;
  return new Response(JSON.stringify({ error: 'Offline' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  });
}

// A release takes over only once its page and every file that page asks for are saved. Otherwise the install
// fails, the worker already running keeps its files, and the browser tries again on a later visit.
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.add(OFFLINE_URL);
    const shellResponse = await fetchWithTimeout('/', INSTALL_TIMEOUT_MS);
    const saved = shellResponse.ok && shellResponse.type !== 'opaque'
      && await cacheShellWithAssets(cache, shellResponse, { forcePrune: true, timeoutMs: INSTALL_TIMEOUT_MS });
    if (!saved) throw new Error('This release did not finish downloading');
    await Promise.all(CORE_STATIC_ASSETS.map((asset) => cache.add(asset).catch(() => undefined)));
    await self.skipWaiting();
  })());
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

    event.respondWith(answerPublicApi(event, request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const response = await fetchWithTimeout(request, NETWORK_TIMEOUT_MS);
        if (response && response.ok && url.origin === self.location.origin && url.pathname !== OFFLINE_URL) {
          const contentType = response.headers?.get?.('content-type') || '';
          if (!contentType || contentType.includes('text/html')) {
            event.waitUntil(cacheShellWithAssets(cache, response.clone()).catch(() => undefined));
          }
        }
        return response;
      } catch {
        const shell = await cache.match('/');
        if (shell && (await hasCompleteShell(cache, shell))) {
          return shell;
        }
        const offline = await cache.match(OFFLINE_URL);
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
