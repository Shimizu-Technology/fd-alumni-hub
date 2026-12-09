import { expect, test } from '@playwright/test'
import { build } from 'vite'
import { offlineSiteMode } from '../src/lib/siteMode'
import { tournament } from '../src/test/fundraiserFixtures'

const origin = 'http://public-perf.fd.test'
// Valid Clerk publishable key format encoding "clerk.example.test$"
const fakeClerkPublishableKey = 'pk_test_Y2xlcmsuZXhhbXBsZS50ZXN0JA'

let assets: Map<string, { contentType: string; body: string }>
let html: string
let adminChunkPath: string | null = null

test.use({ serviceWorkers: 'block' })

test.beforeAll(async () => {
  const result = await build({
    configFile: false,
    envFile: false,
    publicDir: false,
    logLevel: 'silent',
    define: {
      'import.meta.env.VITE_CLERK_PUBLISHABLE_KEY': JSON.stringify(fakeClerkPublishableKey),
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(`${origin}/api/v1`),
    },
    build: { write: false, rollupOptions: { input: 'src/main.tsx' } },
  })
  if (!('output' in result)) throw new Error('Lazy-load E2E build did not return assets.')

  assets = new Map()
  const tags: string[] = []
  for (const file of result.output) {
    const path = `/${file.fileName}`
    if (file.type === 'chunk') {
      assets.set(path, { body: file.code, contentType: 'text/javascript' })
      if (file.isEntry) {
        tags.push(`<script type="module" src="${path}"></script>`)
      } else if (file.fileName.includes('AdminRoutesApp')) {
        adminChunkPath = path
      }
    } else if (typeof file.source === 'string' && path.endsWith('.css')) {
      assets.set(path, { body: file.source, contentType: 'text/css' })
      tags.push(`<link rel="stylesheet" href="${path}">`)
    }
  }
  html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${tags.join('')}<div id="root"></div></html>`
})

test('public home loads zero Clerk or admin chunks; navigating to /admin loads the admin chunk', async ({ page }) => {
  expect(adminChunkPath, 'AdminRoutesApp should be code-split into a lazy chunk').toBeTruthy()

  const clerkRequests: string[] = []
  const adminChunkRequests: string[] = []
  const pageErrors: string[] = []

  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('request', (request) => {
    const url = request.url()
    if (/clerk/i.test(url)) clerkRequests.push(url)
    if (adminChunkPath && url.endsWith(adminChunkPath)) adminChunkRequests.push(url)
  })

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (/clerk/i.test(url.hostname)) {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
    }
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/health') return route.fulfill({ json: { status: 'ok' } })
    if (url.pathname === '/api/v1/public/site-mode') {
      return route.fulfill({ json: { siteMode: { ...offlineSiteMode, tournament }, alerts: [] } })
    }
    if (url.pathname === '/api/v1/public/home') {
      return route.fulfill({ json: { tournament, featuredGames: [], alerts: [], sponsors: [], latestArticles: [] } })
    }
    if (url.pathname === '/api/v1/public/champions') {
      return route.fulfill({ json: { champions: [] } })
    }
    if (url.pathname.startsWith('/api/v1/')) {
      return route.fulfill({ json: {} })
    }
    const asset = assets.get(url.pathname)
    if (asset) return route.fulfill(asset)
    if (route.request().resourceType() !== 'document') return route.fulfill({ status: 204 })
    return route.fulfill({ body: html, contentType: 'text/html' })
  })

  await page.goto(`${origin}/`)
  await expect(page.locator('#main-content')).toBeVisible()

  expect(clerkRequests, 'Public / must make 0 Clerk network requests').toEqual([])
  expect(adminChunkRequests, 'Public / must not load AdminRoutesApp chunk').toEqual([])
  expect(pageErrors).toEqual([])

  await page.goto(`${origin}/admin`)
  await expect.poll(() => adminChunkRequests.length).toBeGreaterThan(0)
})
