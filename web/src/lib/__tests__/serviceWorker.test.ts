import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { WORKER_URL } from '../savedCopy'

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

function loadServiceWorker(fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>, { source = 'public/sw.js', cacheMap = new Map<string, MemoryCache>() } = {}) {
  const swSource = readFileSync(resolve(process.cwd(), source), 'utf8')
  const listeners: Record<string, Array<LifecycleHandler | FetchHandler>> = {
    install: [],
    activate: [],
    fetch: [],
  }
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

  /** What the page gets, and what the worker finishes afterwards. */
  function startFetch(request: Request) {
    let respondedWith: Promise<Response> | null = null
    const background: Promise<unknown>[] = []
    const event: MockFetchEvent = {
      request,
      respondWith: (response) => { respondedWith = Promise.resolve(response) },
      waitUntil: (promise) => { background.push(promise) },
    }
    for (const listener of listeners.fetch as FetchHandler[]) listener(event)
    return { response: respondedWith as Promise<Response> | null, done: () => Promise.all(background) }
  }

  async function dispatchFetch(request: Request): Promise<Response | null> {
    const { response, done } = startFetch(request)
    const answer = response ? await response : null
    await done()
    return answer
  }

  return { cacheMap, cachesMock, fetchMock, skipWaiting, claim, triggerLifecycle, startFetch, dispatchFetch }
}

function makeRequest(url: string, init: RequestInit & { mode?: RequestMode; destination?: string } = {}) {
  const { mode, destination, ...requestInit } = init
  const req = new Request(url, requestInit)
  if (mode) Object.defineProperty(req, 'mode', { value: mode })
  if (destination) Object.defineProperty(req, 'destination', { value: destination })
  return req
}

const typeOf = (url: string) => (url.endsWith('.css') ? 'text/css' : url.endsWith('.js') ? 'application/javascript' : url.endsWith('.woff2') ? 'font/woff2' : 'text/html')
const fileAt = (url: string) => new Response(`file:${url}`, { status: 200, headers: { 'Content-Type': typeOf(url) } })
const addressOf = (input: RequestInfo | URL) => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
const SITE = 'https://fd-alumni.shimizu-technology.com'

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
      return fileAt(url)
    })

    // Seed a stale v2 cache before activation
    await sw.cachesMock.open('fd-alumni-hub-v2')

    await sw.triggerLifecycle('install')
    expect(sw.skipWaiting).toHaveBeenCalledOnce()
    const shell = sw.cacheMap.get('fd-alumni-hub-shell-v6')
    expect(shell).toBeDefined()
    expect(await shell!.match('/')).toBeDefined()
    expect(await shell!.match('/assets/index-v1.js')).toBeDefined()
    expect(await shell!.match('/assets/index-v1.css')).toBeDefined()
    expect(await shell!.match('/offline.html')).toBeDefined()
    expect(await shell!.match('/manifest.json')).toBeDefined()

    await sw.triggerLifecycle('activate')
    expect(sw.claim).toHaveBeenCalledOnce()
    expect(sw.cacheMap.has('fd-alumni-hub-v2')).toBe(false)
    expect(sw.cacheMap.has('fd-alumni-hub-shell-v6')).toBe(true)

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
      return fileAt(url)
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

  it('prunes old hashed /assets/* bundles once a release is two behind, so a page still opening keeps its files', async () => {
    let html = SHELL_HTML_V1
    const sw = loadServiceWorker(async (input) => {
      const url = addressOf(input)
      if (url === '/' || url.endsWith('/schedule')) return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } })
      return fileAt(url)
    })
    const visit = () => sw.dispatchFetch(makeRequest(`${SITE}/schedule`, { mode: 'navigate' }))

    await sw.triggerLifecycle('install')
    const shell = sw.cacheMap.get('fd-alumni-hub-shell-v6')!
    html = SHELL_HTML_V2
    expect(await (await visit())!.text()).toBe(SHELL_HTML_V2)
    expect(await shell.match('/assets/index-v2.js')).toBeDefined()
    expect(await shell.match('/assets/index-v2.css')).toBeDefined()
    expect(await shell.match('/assets/index-v1.js')).toBeDefined()

    html = SHELL_HTML_V2.replaceAll('index-v2', 'index-v3')
    await visit()
    expect(await shell.match('/assets/index-v3.js')).toBeDefined()
    expect(await shell.match('/assets/index-v2.js')).toBeDefined()
    expect(await shell.match('/assets/index-v1.js')).toBeUndefined()
    expect(await shell.match('/assets/index-v1.css')).toBeUndefined()
  })

  /** A site that can deploy, lose files the way Netlify does (its page, with a 200), stall, or go away. */
  function deployment() {
    const site = { html: SHELL_HTML_V1, gone: false, script: 'arrives' as 'arrives' | 'fails' | 'is the page' | 'stalls' }
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = addressOf(input)
      if (site.gone) throw new Error('Offline')
      if (url.endsWith('.js') && site.html.includes(url.slice(url.indexOf('/assets/')))) {
        if (site.script === 'fails') throw new Error('Signal lost')
        if (site.script === 'is the page') return new Response(site.html, { status: 200, headers: { 'Content-Type': 'text/html' } })
        if (site.script === 'stalls') return new Promise<Response>((_, reject) => { init?.signal?.addEventListener('abort', () => reject(new Error('Timed out'))) })
      }
      return /\.(js|css|json|svg|png|html)$/.test(url) ? fileAt(url) : new Response(site.html, { status: 200, headers: { 'Content-Type': 'text/html' } })
    }
    return { site, fetcher }
  }
  const opens = async (sw: ReturnType<typeof loadServiceWorker>, path = '/today') => (await sw.dispatchFetch(makeRequest(`${SITE}${path}`, { mode: 'navigate' })))!.text()
  const script = async (sw: ReturnType<typeof loadServiceWorker>, name: string) => (await sw.dispatchFetch(makeRequest(`${SITE}/assets/${name}.js`, { destination: 'script' })))!

  it.each(['fails', 'is the page'] as const)('opens the last page that works when the new one’s script %s, and the new one once it arrives', async (trouble) => {
    const { site, fetcher } = deployment()
    const sw = loadServiceWorker(fetcher)
    await sw.triggerLifecycle('install')

    site.html = SHELL_HTML_V2
    site.script = trouble
    expect(await opens(sw)).toBe(SHELL_HTML_V1)
    expect((await script(sw, 'index-v1')).headers.get('content-type')).toContain('javascript')
    site.gone = true
    expect(await opens(sw)).toBe(SHELL_HTML_V1)

    site.gone = false
    site.script = 'arrives'
    expect(await opens(sw)).toBe(SHELL_HTML_V2)
    site.gone = true
    expect(await opens(sw)).toBe(SHELL_HTML_V2)
    expect((await script(sw, 'index-v2')).headers.get('content-type')).toContain('javascript')
  })

  it('doesn’t keep anyone waiting on a stalled download', async () => {
    vi.useFakeTimers()
    try {
      const { site, fetcher } = deployment()
      const sw = loadServiceWorker(fetcher)
      await sw.triggerLifecycle('install')
      site.html = SHELL_HTML_V2
      site.script = 'stalls'
      let shown = ''
      const { response, done } = sw.startFetch(makeRequest(`${SITE}/today`, { mode: 'navigate' }))
      void response!.then((page) => page.text()).then((html) => { shown = html })
      await vi.advanceTimersByTimeAsync(5_100)
      expect(shown).toBe(SHELL_HTML_V1)
      const finished = done()
      await vi.advanceTimersByTimeAsync(30_000)
      await finished
    } finally {
      vi.useRealTimers()
    }
  })

  it('never saves the site’s page as a script, even one asked for on its own', async () => {
    const { site, fetcher } = deployment()
    const sw = loadServiceWorker(fetcher)
    await sw.triggerLifecycle('install')
    site.script = 'is the page'
    await script(sw, 'index-v1')
    site.gone = true
    expect((await script(sw, 'index-v1')).headers.get('content-type')).toContain('javascript')
  })

  describe('taking over from the version that was live before (v3)', () => {
    const V3 = 'src/lib/__tests__/fixtures/sw-v3.js'
    async function both() {
      const { site, fetcher } = deployment()
      const old = loadServiceWorker(fetcher, { source: V3 })
      await old.triggerLifecycle('install')
      await old.triggerLifecycle('activate')
      return { site, old, next: loadServiceWorker(fetcher, { cacheMap: old.cacheMap }) }
    }

    it('waits while the new files won’t download, and the old page still opens offline', async () => {
      const { site, old, next } = await both()
      site.html = SHELL_HTML_V2
      site.script = 'is the page'
      await expect(next.triggerLifecycle('install')).rejects.toThrow('did not finish downloading')
      expect(next.skipWaiting).not.toHaveBeenCalled()
      site.gone = true
      expect(await opens(old)).toBe(SHELL_HTML_V1)
      expect((await script(old, 'index-v1')).ok).toBe(true)
    })

    it('recovers a phone the old worker left with a page saved as its script', async () => {
      const { site, old, next } = await both()
      site.html = SHELL_HTML_V2
      site.script = 'is the page'
      await opens(old)
      site.gone = true
      // What the old worker does on its own: a blank page, because its script is a web page.
      expect(await opens(old)).toBe(SHELL_HTML_V2)
      expect((await script(old, 'index-v2')).headers.get('content-type')).toContain('html')

      site.gone = false
      site.script = 'arrives'
      await next.triggerLifecycle('install')
      expect(next.skipWaiting).toHaveBeenCalledOnce()
      await next.triggerLifecycle('activate')
      expect([...next.cacheMap.keys()]).toEqual(['fd-alumni-hub-shell-v6'])
      site.gone = true
      expect(await opens(next)).toBe(SHELL_HTML_V2)
      expect((await script(next, 'index-v2')).headers.get('content-type')).toContain('javascript')
    })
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
      return fileAt(url)
    })

    await sw.triggerLifecycle('install')
    const shell = sw.cacheMap.get('fd-alumni-hub-shell-v6')!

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

describe('a page that never started, back online', () => {
  type Worker = { state: string; addEventListener: (name: string, run: () => void) => void; change: (state: string) => void }
  function stuckPage(register: () => Promise<{ installing: Worker | null }>, workers = true) {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>', html.indexOf('type="module"')))
    const boot = new DOMParser().parseFromString(html, 'text/html')
    const heard: Record<string, (event?: object) => void> = {}
    const waiting = { isConnected: true }
    const reload = vi.fn()
    const asked = vi.fn(register)
    new Function('document', 'window', 'navigator', 'location', 'localStorage', script)(
      { currentScript: waiting, documentElement: { setAttribute: () => undefined }, getElementById: (id: string) => boot.getElementById(id) },
      { addEventListener: (name: string, run: (event?: object) => void) => { heard[name] = run } },
      workers ? { serviceWorker: { register: asked, addEventListener: () => undefined } } : {}, { pathname: '/', reload }, { getItem: () => null },
    )
    return { waiting, asked, reload, online: () => { heard.online() }, broken: (tagName: string) => { heard.error({ target: { tagName } }) }, note: () => boot.getElementById('boot-stuck')! }
  }
  const installing = () => {
    const listeners: (() => void)[] = []
    const worker: Worker = { state: 'installing', addEventListener: (_, run) => { listeners.push(run) }, change: (state) => { worker.state = state; listeners.forEach((run) => run()) } }
    return worker
  }

  it('asks for this same worker again, and says nothing while it installs', async () => {
    const worker = installing()
    const page = stuckPage(async () => ({ installing: worker }))
    page.online()
    expect(page.asked).toHaveBeenCalledWith(WORKER_URL)
    await vi.waitFor(() => expect(page.asked).toHaveResolved())
    worker.change('activated')
    expect(page.note().hidden).toBe(true)
  })

  it('says so, with a Reload button, when that install fails too', async () => {
    const worker = installing()
    const page = stuckPage(async () => ({ installing: worker }))
    page.online()
    await Promise.resolve()
    await Promise.resolve()
    worker.change('redundant')
    expect(page.note().hidden).toBe(false)
    expect(page.note().textContent).toContain('This page didn’t finish loading.')
    page.note().querySelector('button')!.click()
    expect(page.reload).toHaveBeenCalledOnce()
  })

  it('says so when the worker can’t be asked for, or the phone has none', async () => {
    const failed = stuckPage(async () => { throw new Error('Signal lost') })
    failed.online()
    await vi.waitFor(() => expect(failed.note().hidden).toBe(false))
    const without = stuckPage(async () => ({ installing: null }), false)
    without.online()
    expect(without.note().hidden).toBe(false)
  })

  it('says it is still loading, not that it failed, until it has', () => {
    vi.useFakeTimers()
    try {
      const page = stuckPage(async () => ({ installing: null }))
      vi.advanceTimersByTime(14_000)
      expect(page.note().hidden).toBe(true)
      vi.advanceTimersByTime(2_000)
      expect(page.note().hidden).toBe(false)
      expect(page.note().textContent).toMatch(/^Still loading\./)
      page.note().querySelector('button')!.click()
      expect(page.reload).toHaveBeenCalledOnce()
      page.broken('SCRIPT')
      expect(page.note().textContent).toMatch(/^This page didn’t finish loading\./)

      const started = stuckPage(async () => ({ installing: null }))
      started.waiting.isConnected = false
      vi.advanceTimersByTime(60_000)
      expect(started.note().hidden).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says at once that a script came back broken, and keeps saying it', () => {
    vi.useFakeTimers()
    try {
      const page = stuckPage(async () => ({ installing: null }))
      page.broken('IMG')
      expect(page.note().hidden).toBe(true)
      page.broken('SCRIPT')
      expect(page.note().hidden).toBe(false)
      vi.advanceTimersByTime(20_000)
      expect(page.note().textContent).toMatch(/^This page didn’t finish loading\./)
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves a page alone once it has started', () => {
    const page = stuckPage(async () => ({ installing: null }))
    page.waiting.isConnected = false
    page.online()
    expect(page.asked).not.toHaveBeenCalled()
    expect(page.note().hidden).toBe(true)
  })
})
