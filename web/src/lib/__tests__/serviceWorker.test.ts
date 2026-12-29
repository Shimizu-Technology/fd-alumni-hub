import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

type FetchHandler = (event: MockFetchEvent) => void
type LifecycleHandler = (event: MockExtendableEvent) => void

interface MockExtendableEvent {
  waitUntil: (promise: Promise<unknown>) => void
}

interface MockFetchEvent extends MockExtendableEvent {
  request: Request
  respondWith: (response: Response | Promise<Response>) => void
}

class MemoryCache {
  readonly store = new Map<string, Response>()

  private keyFor(input: RequestInfo | URL): string {
    if (typeof input === 'string') return new URL(input, 'https://fd-alumni.shimizu-technology.com').href
    if (input instanceof URL) return input.href
    return new URL(input.url, 'https://fd-alumni.shimizu-technology.com').href
  }

  async add(input: RequestInfo | URL) {
    const url = this.keyFor(input)
    const response = await this.fetcher(url)
    if (!response.ok) throw new Error(`Failed to fetch ${url}`)
    this.store.set(url, response.clone())
  }

  async put(input: RequestInfo | URL, response: Response) {
    const key = this.keyFor(input)
    // Refresh insertion order on update so oldest entries are pruned first.
    this.store.delete(key)
    this.store.set(key, response.clone())
  }

  async match(input: RequestInfo | URL) {
    const found = this.store.get(this.keyFor(input))
    return found ? found.clone() : undefined
  }

  async keys() {
    return Array.from(this.store.keys()).map((url) => new Request(url))
  }

  async delete(input: RequestInfo | URL) {
    return this.store.delete(this.keyFor(input))
  }

  constructor(private readonly fetcher: (url: string, init?: RequestInit) => Promise<Response>) {}
}

function loadServiceWorker(fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const swSource = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8')
  const listeners: Record<string, Array<LifecycleHandler | FetchHandler>> = {
    install: [],
    activate: [],
    fetch: [],
  }
  const cacheMap = new Map<string, MemoryCache>()
  const skipWaiting = vi.fn().mockResolvedValue(undefined)
  const claim = vi.fn().mockResolvedValue(undefined)
  const fetchMock = vi.fn(fetchImpl)

  const cachesMock = {
    open: async (name: string) => {
      if (!cacheMap.has(name)) cacheMap.set(name, new MemoryCache((url, init) => fetchMock(url, init)))
      return cacheMap.get(name)!
    },
    keys: async () => Array.from(cacheMap.keys()),
    delete: async (name: string) => cacheMap.delete(name),
    match: async (input: RequestInfo | URL) => {
      for (const cache of cacheMap.values()) {
        const hit = await cache.match(input)
        if (hit) return hit
      }
      return undefined
    },
  }

  const selfMock = {
    location: new URL('https://fd-alumni.shimizu-technology.com/sw.js'),
    addEventListener: (type: string, cb: LifecycleHandler | FetchHandler) => {
      listeners[type]?.push(cb)
    },
    skipWaiting,
    clients: { claim },
  }

  const runner = new Function(
    'self', 'caches', 'fetch', 'Response', 'URL', 'AbortController', 'setTimeout', 'clearTimeout',
    swSource,
  )
  runner(selfMock, cachesMock, fetchMock, Response, URL, AbortController, setTimeout, clearTimeout)

  async function triggerLifecycle(type: 'install' | 'activate') {
    const pending: Promise<unknown>[] = []
    const event: MockExtendableEvent = { waitUntil: (promise) => { pending.push(promise) } }
    for (const listener of listeners[type] as LifecycleHandler[]) listener(event)
    await Promise.all(pending)
  }

  async function dispatchFetch(request: Request): Promise<Response | null> {
    let respondedWith: Promise<Response> | null = null
    const background: Promise<unknown>[] = []
    const event: MockFetchEvent = {
      request,
      respondWith: (response) => { respondedWith = Promise.resolve(response) },
      waitUntil: (promise) => { background.push(promise) },
    }
    for (const listener of listeners.fetch as FetchHandler[]) listener(event)
    const response = respondedWith ? await respondedWith : null
    await Promise.all(background)
    return response
  }

  return { cacheMap, cachesMock, fetchMock, skipWaiting, claim, triggerLifecycle, dispatchFetch }
}

function makeRequest(url: string, init: RequestInit & { mode?: RequestMode; destination?: string } = {}) {
  const { mode, destination, ...requestInit } = init
  const req = new Request(url, requestInit)
  if (mode) Object.defineProperty(req, 'mode', { value: mode })
  if (destination) Object.defineProperty(req, 'destination', { value: destination })
  return req
}

const SHELL_HTML_V1 = '<!doctype html><html><head><link rel="stylesheet" href="/assets/index-v1.css"><script type="module" src="/assets/index-v1.js"></script></head><body><div id="root"></div></body></html>'
const SHELL_HTML_V2 = '<!doctype html><html><head><link rel="stylesheet" href="/assets/index-v2.css"><script type="module" src="/assets/index-v2.js"></script></head><body><div id="root"></div></body></html>'

describe('public/sw.js offline caching', () => {
  it('pre-caches shell HTML plus its hashed JS/CSS bundles on install and cleans stale caches on activate', async () => {
    let online = true
    const sw = loadServiceWorker(async (input) => {
      if (!online) throw new Error('Offline')
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.endsWith('/icon-512.png')) throw new Error('Network hiccup')
      if (url === '/' || url === 'https://fd-alumni.shimizu-technology.com/') {
        return new Response(SHELL_HTML_V1, { status: 200, headers: { 'Content-Type': 'text/html' } })
      }
      if (url.endsWith('/assets/index-v1.js')) {
        return new Response('console.log("app-v1")', { status: 200, headers: { 'Content-Type': 'application/javascript' } })
      }
      if (url.endsWith('/assets/index-v1.css')) {
        return new Response('body{color:#fff}', { status: 200, headers: { 'Content-Type': 'text/css' } })
      }
      return new Response(`asset:${url}`, { status: 200, headers: { 'Content-Type': 'text/html' } })
    })

    // Seed a stale v2 cache before activation
    await sw.cachesMock.open('fd-alumni-hub-v2')

    await sw.triggerLifecycle('install')
    expect(sw.skipWaiting).toHaveBeenCalledOnce()
    const shell = sw.cacheMap.get('fd-alumni-hub-shell-v5')
    expect(shell).toBeDefined()
    expect(await shell!.match('/')).toBeDefined()
    expect(await shell!.match('/assets/index-v1.js')).toBeDefined()
    expect(await shell!.match('/assets/index-v1.css')).toBeDefined()
    expect(await shell!.match('/offline.html')).toBeDefined()
    expect(await shell!.match('/manifest.json')).toBeDefined()

    await sw.triggerLifecycle('activate')
    expect(sw.claim).toHaveBeenCalledOnce()
    expect(sw.cacheMap.has('fd-alumni-hub-v2')).toBe(false)
    expect(sw.cacheMap.has('fd-alumni-hub-shell-v5')).toBe(true)

    // First-visit offline reload immediately works without a prior second page load
    online = false
    const offlineNav = await sw.dispatchFetch(
      makeRequest('https://fd-alumni.shimizu-technology.com/today', { mode: 'navigate' }),
    )
    expect(await offlineNav!.text()).toBe(SHELL_HTML_V1)
    const offlineJs = await sw.dispatchFetch(
      makeRequest('https://fd-alumni.shimizu-technology.com/assets/index-v1.js', { destination: 'script' }),
    )
    expect(await offlineJs!.text()).toBe('console.log("app-v1")')
    const offlineCss = await sw.dispatchFetch(
      makeRequest('https://fd-alumni.shimizu-technology.com/assets/index-v1.css', { destination: 'style' }),
    )
    expect(await offlineCss!.text()).toBe('body{color:#fff}')
  })

  it('doesn’t take over while any file of its page is missing, and shows /offline.html rather than a blank page', async () => {
    let online = true
    const sw = loadServiceWorker(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (!online) throw new Error('Offline')
      if (url.endsWith('/offline.html')) return new Response('<html>Offline Page</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
      if (url === '/' || url === 'https://fd-alumni.shimizu-technology.com/') {
        return new Response(SHELL_HTML_V1, { status: 200, headers: { 'Content-Type': 'text/html' } })
      }
      // Simulate the main JS bundle failing to download during install
      if (url.endsWith('/assets/index-v1.js')) throw new Error('Bundle fetch failed')
      if (url.endsWith('/assets/index-v1.css')) return new Response('body{}', { status: 200, headers: { 'Content-Type': 'text/css' } })
      return new Response('ok', { status: 200 })
    })

    await expect(sw.triggerLifecycle('install')).rejects.toThrow('did not finish downloading')
    expect(sw.skipWaiting).not.toHaveBeenCalled()
    online = false

    const navResponse = await sw.dispatchFetch(
      makeRequest('https://fd-alumni.shimizu-technology.com/today', { mode: 'navigate' }),
    )
    expect(navResponse).not.toBeNull()
    expect(await navResponse!.text()).toBe('<html>Offline Page</html>')
  })

  it('keeps the last whole release saved when the next one only half downloads', async () => {
    let version = 1
    let online = true
    const sw = loadServiceWorker(async (input) => {
      if (!online) throw new Error('Offline')
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url === '/' || url === 'https://fd-alumni.shimizu-technology.com/' || url.endsWith('/today')) {
        return new Response(version === 1 ? SHELL_HTML_V1 : SHELL_HTML_V2, { status: 200, headers: { 'Content-Type': 'text/html' } })
      }
      if (url.endsWith('/assets/index-v2.js')) throw new Error('Bundle fetch failed')
      return new Response(`bundle:${url}`, { status: 200, headers: { 'Content-Type': 'application/javascript' } })
    })
    await sw.triggerLifecycle('install')
    version = 2
    await expect(sw.triggerLifecycle('install')).rejects.toThrow()
    expect(sw.skipWaiting).toHaveBeenCalledOnce()
    await sw.dispatchFetch(makeRequest('https://fd-alumni.shimizu-technology.com/today', { mode: 'navigate' }))

    online = false
    const page = await sw.dispatchFetch(makeRequest('https://fd-alumni.shimizu-technology.com/today', { mode: 'navigate' }))
    expect(await page!.text()).toBe(SHELL_HTML_V1)
    const script = await sw.dispatchFetch(makeRequest('https://fd-alumni.shimizu-technology.com/assets/index-v1.js', { destination: 'script' }))
    expect(script!.ok).toBe(true)
  })

  it('prunes old hashed /assets/* bundles when a newer shell HTML is cached on navigation', async () => {
    let version = 1
    const sw = loadServiceWorker(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url === '/' || url === 'https://fd-alumni.shimizu-technology.com/' || url.endsWith('/schedule')) {
        return new Response(version === 1 ? SHELL_HTML_V1 : SHELL_HTML_V2, {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      }
      return new Response(`bundle:${url}`, { status: 200, headers: { 'Content-Type': 'application/javascript' } })
    })

    await sw.triggerLifecycle('install')
    const shell = sw.cacheMap.get('fd-alumni-hub-shell-v5')!
    expect(await shell.match('/assets/index-v1.js')).toBeDefined()

    version = 2
    await sw.dispatchFetch(makeRequest('https://fd-alumni.shimizu-technology.com/schedule', { mode: 'navigate' }))
    expect(await shell.match('/assets/index-v2.js')).toBeDefined()
    expect(await shell.match('/assets/index-v2.css')).toBeDefined()
    expect(await shell.match('/assets/index-v1.js')).toBeUndefined()
    expect(await shell.match('/assets/index-v1.css')).toBeUndefined()
  })

  it('keeps cached lazy chunks and fonts in SHELL_CACHE across same-HTML online navigations, then prunes them on deploy', async () => {
    let version = 1
    const sw = loadServiceWorker(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (
        url === '/'
        || url === 'https://fd-alumni.shimizu-technology.com/'
        || url.endsWith('/today')
        || url.endsWith('/history')
      ) {
        return new Response(version === 1 ? SHELL_HTML_V1 : SHELL_HTML_V2, {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      }
      return new Response(`asset:${url}`, { status: 200, headers: { 'Content-Type': 'application/javascript' } })
    })

    await sw.triggerLifecycle('install')
    const shell = sw.cacheMap.get('fd-alumni-hub-shell-v5')!

    // Cache a lazy route chunk and a Vite-emitted font via normal static asset fetches
    await sw.dispatchFetch(
      makeRequest('https://fd-alumni.shimizu-technology.com/assets/AdminRoutesApp-v1.js', { destination: 'script' }),
    )
    await sw.dispatchFetch(
      makeRequest('https://fd-alumni.shimizu-technology.com/assets/barlow-v1.woff2', { destination: 'font' }),
    )
    expect(await shell.match('/assets/AdminRoutesApp-v1.js')).toBeDefined()
    expect(await shell.match('/assets/barlow-v1.woff2')).toBeDefined()

    // Routine online navigation with identical shell HTML must NOT evict lazy chunks or fonts
    await sw.dispatchFetch(makeRequest('https://fd-alumni.shimizu-technology.com/today', { mode: 'navigate' }))
    expect(await shell.match('/assets/AdminRoutesApp-v1.js')).toBeDefined()
    expect(await shell.match('/assets/barlow-v1.woff2')).toBeDefined()
    expect(await shell.match('/assets/index-v1.js')).toBeDefined()

    // New deploy updates shell HTML -> stale bundles and old lazy chunks are pruned
    version = 2
    await sw.dispatchFetch(makeRequest('https://fd-alumni.shimizu-technology.com/history', { mode: 'navigate' }))
    expect(await shell.match('/assets/index-v2.js')).toBeDefined()
    expect(await shell.match('/assets/index-v2.css')).toBeDefined()
    expect(await shell.match('/assets/AdminRoutesApp-v1.js')).toBeUndefined()
    expect(await shell.match('/assets/barlow-v1.woff2')).toBeUndefined()
    expect(await shell.match('/assets/index-v1.js')).toBeUndefined()
  })

  it('uses stale-while-revalidate for same-origin static assets', async () => {
    let version = 1
    const sw = loadServiceWorker(async () => new Response(`console.log(${version})`, {
      status: 200,
      headers: { 'Content-Type': 'application/javascript' },
    }))

    const assetUrl = 'https://fd-alumni.shimizu-technology.com/assets/app.js'
    const first = await sw.dispatchFetch(makeRequest(assetUrl, { destination: 'script' }))
    expect(await first!.text()).toBe('console.log(1)')

    version = 2
    const second = await sw.dispatchFetch(makeRequest(assetUrl, { destination: 'script' }))
    expect(await second!.text()).toBe('console.log(1)')

    const third = await sw.dispatchFetch(makeRequest(assetUrl, { destination: 'script' }))
    expect(await third!.text()).toBe('console.log(2)')
  })

  it('caches allowlisted public tournament API endpoints across same-origin and Render cross-origin and falls back on timeout or offline', async () => {
    vi.useFakeTimers()
    try {
      let mode: 'online' | 'offline' | 'hung' = 'online'
      const sw = loadServiceWorker(async (input, init) => {
        if (mode === 'offline') throw new Error('Gym signal lost')
        if (mode === 'hung') {
          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('Timed out', 'AbortError')))
          })
        }
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        return new Response(JSON.stringify({ ok: true, url }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      })

      const endpoints = [
        'https://fd-alumni-hub.onrender.com/api/v1/public/today?date=2026-07-03',
        'https://fd-alumni-hub.onrender.com/api/v1/public/schedule?year=2026',
        'https://fd-alumni-hub.onrender.com/api/v1/public/standings?year=2026',
        'https://fd-alumni.shimizu-technology.com/api/v1/public/site-mode',
        'https://fd-alumni.shimizu-technology.com/api/v1/public/home',
        'https://fd-alumni.shimizu-technology.com/api/v1/public/tournaments',
      ]

      for (const url of endpoints) {
        const liveRes = await sw.dispatchFetch(makeRequest(url))
        expect(liveRes?.ok).toBe(true)
      }

      mode = 'offline'
      for (const url of endpoints) {
        const cachedRes = await sw.dispatchFetch(makeRequest(url))
        expect(cachedRes?.ok).toBe(true)
        const body = await cachedRes!.json()
        expect(body).toEqual({ ok: true, url })
      }

      // Hung gym Wi-Fi falls back to the cached response
      mode = 'hung'
      const pending = sw.dispatchFetch(makeRequest(endpoints[0]))
      await vi.advanceTimersByTimeAsync(20_000)
      const timedOutRes = await pending
      expect(timedOutRes?.ok).toBe(true)
      expect(await timedOutRes!.json()).toEqual({ ok: true, url: endpoints[0] })
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks a saved copy as one, and never a fresh answer', async () => {
    let online = true
    const sw = loadServiceWorker(async () => {
      if (!online) throw new Error('Gym signal lost')
      return new Response('{"donationUrl":"https://give.example.com"}', { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    const home = 'https://fd-alumni.shimizu-technology.com/api/v1/public/home'
    expect((await sw.dispatchFetch(makeRequest(home)))!.headers.get('X-FD-Saved-Copy')).toBeNull()
    online = false
    const saved = await sw.dispatchFetch(makeRequest(home))
    expect(saved!.headers.get('X-FD-Saved-Copy')).toBe('1')
    expect(await saved!.json()).toEqual({ donationUrl: 'https://give.example.com' })
  })

  it('waits for a slow answer when nothing is saved, and keeps it for the next read', async () => {
    vi.useFakeTimers()
    try {
      let score = 40
      const sw = loadServiceWorker(() => new Promise((resolve) => {
        setTimeout(() => resolve(new Response(JSON.stringify({ score }), { status: 200 })), 12_000)
      }))
      const today = 'https://fd-alumni.shimizu-technology.com/api/v1/public/today'
      const first = sw.dispatchFetch(makeRequest(today))
      await vi.advanceTimersByTimeAsync(12_000)
      expect(await (await first)!.json()).toEqual({ score: 40 })

      // Too slow for the page to wait again, so it gets the saved copy while the new one is still fetched.
      score = 44
      const second = sw.dispatchFetch(makeRequest(today))
      await vi.advanceTimersByTimeAsync(12_000)
      expect((await second)!.headers.get('X-FD-Saved-Copy')).toBe('1')
      const kept = await sw.cacheMap.get('fd-alumni-hub-api-v2')!.match(today)
      expect(await kept!.json()).toEqual({ score: 44 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('bounds the public API cache to 30 most recent entries', async () => {
    const sw = loadServiceWorker(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      return new Response(JSON.stringify({ url }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })

    for (let day = 1; day <= 35; day += 1) {
      await sw.dispatchFetch(makeRequest(`https://fd-alumni-hub.onrender.com/api/v1/public/today?date=2027-07-${String(day).padStart(2, '0')}`))
    }

    const apiCache = sw.cacheMap.get('fd-alumni-hub-api-v2')!
    expect(apiCache.store.size).toBe(30)
    expect(await apiCache.match('https://fd-alumni-hub.onrender.com/api/v1/public/today?date=2027-07-01')).toBeUndefined()
    expect(await apiCache.match('https://fd-alumni-hub.onrender.com/api/v1/public/today?date=2027-07-35')).toBeDefined()
  })

  it('never caches admin endpoints, non-GET requests, authorized requests, or non-allowlisted API paths', async () => {
    const sw = loadServiceWorker(async () => new Response(JSON.stringify({ secret: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))

    const blockedRequests = [
      makeRequest('https://fd-alumni-hub.onrender.com/api/v1/admin/games'),
      makeRequest('https://fd-alumni.shimizu-technology.com/api/v1/admin/site-mode'),
      makeRequest('https://fd-alumni-hub.onrender.com/api/v1/me'),
      makeRequest('https://fd-alumni-hub.onrender.com/api/v1/public/today', {
        headers: { Authorization: 'Bearer secret-token' },
      }),
      makeRequest('https://fd-alumni-hub.onrender.com/api/v1/public/today', { method: 'POST' }),
      makeRequest('https://fd-alumni-hub.onrender.com/api/v1/public/predictions/1/vote', { method: 'POST' }),
      makeRequest('https://fd-alumni-hub.onrender.com/api/v1/public/sponsors'),
    ]

    for (const req of blockedRequests) {
      const intercepted = await sw.dispatchFetch(req)
      expect(intercepted).toBeNull()
    }

    expect(sw.cacheMap.get('fd-alumni-hub-api-v2')).toBeUndefined()
    expect(sw.fetchMock).not.toHaveBeenCalled()
  })
})
