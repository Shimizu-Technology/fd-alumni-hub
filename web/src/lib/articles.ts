import { photoNote } from './photos'
import type { Article } from './types'

/** Publisher logos and nav banners stand in for missing art; treat them as "no image". */
export function isRealArticleImage(src?: string | null): src is string {
  if (!src) return false
  const note = photoNote(src)
  if (note?.kind === 'graphic' || note?.dead) return false
  const file = src.split('?')[0].split('/').pop() || ''
  return !/(logo|navlogo|favicon|placeholder|default)/i.test(file)
}

/** Old ticket-shop pages were imported as articles. They sell nothing now, and they were never news. */
function isTicketListing(article: Article) {
  try { return /(^|\.)(guamtime\.net|hafapass\.)/i.test(new URL(article.url).hostname) } catch { return false }
}

/** Imported rows that don't match the story at its source: a page that is gone, and a wrong date. */
const deadStories = new Set(['https://www.guamsportsnetwork.com/2022/0204-reclaims-fd-alumni-hoops-reign/'])
const storyDates: Record<string, string> = {
  'https://www.guampdn.com/sports/top-10-sports-stories-of-2025-geckos-football-gets-1/article_0b1e68aa-8654-470a-8e12-a44274c6561d.html': '2025-12-29T17:30:00+10:00',
}

export function pressStories(articles?: Article[] | null) {
  return (articles || [])
    .filter((article) => !isTicketListing(article) && !deadStories.has(article.url))
    .map((article) => (storyDates[article.url] ? { ...article, publishedAt: storyDates[article.url] } : article))
}

const twoDigits = (value: string) => value.slice(-2).padStart(2, '0')

/**
 * Whether a story's headline or summary names the class: "Class of 2006", "'06",
 * "02/04", or "2006" on its own in a season that isn't 2006. Written without
 * lookbehind, which older iPhones can't read.
 */
export function namesClass(article: Pick<Article, 'title' | 'excerpt' | 'tournamentYear' | 'publishedAt'>, key: string, year: number) {
  const text = `${article.title} ${article.excerpt || ''}`.replace(/[‘’`]/g, "'")
    .replace(/(^|[^\d'/])\d{2} ?[-–] ?\d{2}(?![\d'/])/g, '$1') // a score: "’79 and ’80, 55-54" isn't the Class of 1955
  const season = article.tournamentYear || Number((article.publishedAt || '').slice(0, 4)) || null
  const said = (list: string) => (list.match(/\d+/g) || []).some((value) => (value.length === 4 ? Number(value) === year : twoDigits(value) === key))
  if ([...text.matchAll(/class(?:es)?[ -]of[ -]((?:'?\d+|[/&,\s]|and\b)+)/gi)].some((match) => said(match[1]))) return true
  if (new RegExp(`(^|[^\\d])'${key}(?!\\d)`).test(text)) return true
  if ([...text.matchAll(/'?\d{2,4}(?:\/'?\d{1,4})+/g)].some((match) => said(match[0]))) return true
  if (season === year) return false
  return [...text.matchAll(/\d+/g)].some((match) => match[0] === String(year)
    && !/(?:january|february|march|april|may|june|july|august|september|october|november|december|\bin|\bsince)\s+$/i.test(text.slice(0, match.index))
    && !/^(?:…|\.\.\.|\s+(?:title game|tournament|season|fd alumni)\b)/i.test(text.slice(match.index + match[0].length)))
}
