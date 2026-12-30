import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { SeoManager, seoForPath } from '../SeoManager'

describe('SeoManager', () => {
  const publicPaths = [
    '/',
    '/host-year',
    '/host-year/co2017-host-year',
    '/host-year/events/1',
    '/fundraisers/1',
    '/today',
    '/schedule',
    '/bracket',
    '/standings',
    '/tickets',
    '/watch',
    '/news',
    '/gallery',
    '/history',
    '/history/2026',
    '/classes/2017',
    '/teams',
    '/teams/42',
    '/sponsors',
    '/info',
    '/privacy',
  ]

  it('provides indexable titles for every active public route', () => {
    for (const path of publicPaths) {
      const seo = seoForPath(path)
      expect(seo.title, `Unexpected fallback title for ${path}`).not.toContain('Page unavailable')
      expect(seo.robots, `Unexpected noindex for ${path}`).toBeUndefined()
    }
  })

  it('names the class in a class page title', () => {
    expect(seoForPath('/classes/06').title).toBe('Class of 2006 | FD Alumni Basketball')
    expect(seoForPath('/classes/12%20Pack').title).not.toContain('20 |')
    expect(() => seoForPath('/classes/50%')).not.toThrow()
    expect(seoForPath('/history/2024').title).toBe('2024 tournament | FD Alumni Basketball')
  })

  it('names another night by its date, not as tonight', () => {
    expect(seoForPath('/today', '?date=2024-06-29').title).toBe('Saturday, June 29, 2024 | FD Alumni Basketball')
    expect(seoForPath('/today', '?date=nonsense').title).toBe('Tonight in The Jungle | FD Alumni Basketball')
    expect(seoForPath('/today').title).toBe('Tonight in The Jungle | FD Alumni Basketball')
  })

  it('marks admin and unknown routes noindex', () => {
    expect(seoForPath('/admin').robots).toBe('noindex,nofollow')
    expect(seoForPath('/admin/campaign/finance').robots).toBe('noindex,nofollow')
    expect(seoForPath('/does-not-exist').title).toContain('Page unavailable')
    expect(seoForPath('/does-not-exist').robots).toBe('noindex,nofollow')
  })

  it('sets document.title and robots meta when rendered on /fundraisers/1', () => {
    render(
      <MemoryRouter initialEntries={['/fundraisers/1']}>
        <SeoManager />
      </MemoryRouter>,
    )
    expect(document.title).toBe('Fundraiser | FD Alumni Basketball')
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index,follow')
  })
})
