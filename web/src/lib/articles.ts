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

export function pressStories(articles?: Article[] | null) {
  return (articles || []).filter((article) => !isTicketListing(article))
}

const twoDigits = (value: string) => value.slice(-2).padStart(2, '0')

/**
 * Whether a story's headline or summary names the class: "Class of 2006", "'06",
 * "02/04", or "2006" on its own in a season that isn't 2006. Written without
 * lookbehind, which older iPhones can't read.
 */
export function namesClass(article: Pick<Article, 'title' | 'excerpt' | 'tournamentYear' | 'publishedAt'>, key: string, year: number) {
  const text = `${article.title} ${article.excerpt || ''}`.replace(/[‘’`]/g, "'")
  const season = article.tournamentYear || Number((article.publishedAt || '').slice(0, 4)) || null
  const said = (list: string) => (list.match(/\d+/g) || []).some((value) => (value.length === 4 ? Number(value) === year : twoDigits(value) === key))
  if ([...text.matchAll(/class(?:es)?[ -]of[ -]((?:'?\d+|[/&,\s]|and\b)+)/gi)].some((match) => said(match[1]))) return true
  if (new RegExp(`(^|[^\\d])'${key}(?!\\d)`).test(text)) return true
  if ([...text.matchAll(/'?\d{2,4}(?:\/'?\d{1,4})+/g)].some((match) => said(match[0]))) return true
  if (season === year) return false
  return [...text.matchAll(/\d+/g)].some((match) => match[0] === String(year) && !/(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+$/i.test(text.slice(0, match.index)))
}
