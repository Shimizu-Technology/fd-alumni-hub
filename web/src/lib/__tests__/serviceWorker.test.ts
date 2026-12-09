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
    this.store.set(this.keyFor(input), response.clone())
  }

  async match(input: RequestInfo | URL) {
    const found = this.store.get(this.keyFor(input))
    return found ? found.clone() : undefined
  }

  constructor(private readonly fetcher: (url: string) => Promise<Response>) {}
}

function loadServiceWorker(fetchImpl: (input: RequestInfo | URL) => Promise<Response>) {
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
      if (!cacheMap.has(name)) cacheMap.set(name, new MemoryCache((url) => fetchMock(url)))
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

  const runner = new Function('self', 'caches', 'fetch', 'Response', 'URL', swSource)
  runner(selfMock, cachesMock, fetchMock, Response, URL)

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

describe('public/sw.js offline caching', () => {
  it('pre-caches app shell assets gracefully on install and cleans stale caches on activate', async () => {
    const sw = loadServiceWorker(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.endsWith('/icon-512.png')) throw new Error('Network hiccup')
      return new Response(`asset:${url}`, { status: 200, headers: { 'Content-Type': 'text/html' } })
    })

    // Seed a stale v2 cache before activation
    await sw.cachesMock.open('fd-alumni-hub-v2')

    await sw.triggerLifecycle('install')
    expect(sw.skipWaiting).toHaveBeenCalledOnce()
    const shell = sw.cacheMap.get('fd-alumni-hub-shell-v3')
    expect(shell).toBeDefined()
    expect(await shell!.match('/')).toBeDefined()
    expect(await shell!.match('/offline.html')).toBeDefined()
    expect(await shell!.match('/manifest.json')).toBeDefined()

    await sw.triggerLifecycle('activate')
    expect(sw.claim).toHaveBeenCalledOnce()
    expect(sw.cacheMap.has('fd-alumni-hub-v2')).toBe(false)
    expect(sw.cacheMap.has('fd-alumni-hub-shell-v3')).toBe(true)
  })

  it('falls back to cached SPA shell "/" first on offline navigation, then "/offline.html"', async () => {
    let online = true
    const sw = loadServiceWorker(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (!online) throw new Error('Offline')
      if (url.endsWith('/offline.html')) return new Response('<html>Offline Page</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
      return new Response('<html>SPA Shell</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
    })

    await sw.triggerLifecycle('install')

    online = false
    const navResponse = await sw.dispatchFetch(
      makeRequest('https://fd-alumni.shimizu-technology.com/today', { mode: 'navigate' }),
    )
    expect(navResponse).not.toBeNull()
    expect(await navResponse!.text()).toBe('<html>SPA Shell</html>')

    // Remove cached '/' and verify fallback to '/offline.html'
    sw.cacheMap.get('fd-alumni-hub-shell-v3')!.store.delete('https://fd-alumni.shimizu-technology.com/')
    const offlineResponse = await sw.dispatchFetch(
      makeRequest('https://fd-alumni.shimizu-technology.com/schedule', { mode: 'navigate' }),
    )
    expect(offlineResponse).not.toBeNull()
    expect(await offlineResponse!.text()).toBe('<html>Offline Page</html>')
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

    // Background revalidation updated the cache for the next load
    const third = await sw.dispatchFetch(makeRequest(assetUrl, { destination: 'script' }))
    expect(await third!.text()).toBe('console.log(2)')
  })

  it('caches allowlisted public tournament API endpoints across same-origin and Render cross-origin for offline fallback', async () => {
    let online = true
    const sw = loadServiceWorker(async (input) => {
      if (!online) throw new Error('Gym signal lost')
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

    online = false
    for (const url of endpoints) {
      const cachedRes = await sw.dispatchFetch(makeRequest(url))
      expect(cachedRes?.ok).toBe(true)
      const body = await cachedRes!.json()
      expect(body).toEqual({ ok: true, url })
    }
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

    expect(sw.cacheMap.get('fd-alumni-hub-api-v1')).toBeUndefined()
    expect(sw.fetchMock).not.toHaveBeenCalled()
  })
})
