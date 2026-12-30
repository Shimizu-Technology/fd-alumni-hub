import { expect, it } from 'vitest'
import { buildSitemapXml } from '../../../config/siteUrl'
import { seoForPath } from '../../components/SeoManager'

it('lists every public page in the sitemap, and nothing hidden from search', () => {
  const paths = [...buildSitemapXml('https://fd.example.com').matchAll(/<loc>https:\/\/fd\.example\.com([^<]*)<\/loc>/g)].map(([, path]) => path)
  expect([...paths].sort()).toEqual(['/', '/bracket', '/gallery', '/history', '/host-year', '/info', '/news', '/privacy', '/schedule', '/sponsors', '/standings', '/teams', '/tickets', '/today', '/watch'])
  expect(paths.filter((path) => seoForPath(path).robots)).toEqual([])
})
