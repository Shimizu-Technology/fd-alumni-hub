import type { BrowserContext, Page } from '@playwright/test'

/** The site's photos live on other hosts. Tests use a local picture, so they never depend on those. */
export async function useLocalPhotos(target: Page | BrowserContext) {
  await target.route((url) => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', (route) => (
    route.request().resourceType() === 'image' ? route.fulfill({ path: 'public/brand/fd-crest.png' }) : route.fallback()
  ))
}
