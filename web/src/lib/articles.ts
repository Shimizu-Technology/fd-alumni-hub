import { photoNote } from './photos'
import { spellOutTeamNames } from './teamNames'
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

/** These were reworded when they were imported. This is each paper's own headline. */
const ownHeadlines: Record<string, string> = {
  'https://www.guamsportsnetwork.com/2023/class-of-2013-kings-of-friarfest/': 'CLASS OF 2013 KINGS OF FRIARFEST',
  'https://www.guamsportsnetwork.com/2019/2006-captures-seventh-fd-alumni-title/': '2006 CAPTURES SEVENTH FD ALUMNI TITLE',
  'https://www.guamsportsnetwork.com/2015/2013-wins-first-ever-fd-alumni-tourney/': '2013 WINS FIRST EVER FD ALUMNI TOURNEY',
  'https://www.guamsportsnetwork.com/2014/2004-wins-coveted-fd-alumni-title/': '2004 WINS COVETED FD ALUMNI TITLE',
  'https://www.guamsportsnetwork.com/2018/live-video-fd-alumni-tournament-finals/': '2002/04 REPEAT AS FD ALUMNI CHAMPIONS',
  'https://www.guamsportsnetwork.com/2022/02-04-reclaims-fd-alumni-hoops-reign/': '’02/’04 RECLAIMS FD ALUMNI HOOPS REIGN',
  'https://www.guamsportsnetwork.com/2013/fd-06-on-tetravalent-streak/': 'FD ’06 ON TETRAVALENT STREAK',
  'https://www.guampdn.com/sports/top-10-sports-stories-of-2025-geckos-football-gets-1/article_0b1e68aa-8654-470a-8e12-a44274c6561d.html': 'Top 10 sports stories of 2025: Geckos football gets #1',
  'https://www.guamsportsnetwork.com/2025/02-04-captures-4th-fd-alumni-crown/': '’02/’04 CAPTURES 4TH FD ALUMNI CROWN',
  'https://www.postguam.com/sports/local/99-97-downs-02-44-35-95-set-to-challenge-99-97-for-title/article_d0c41798-5f84-5448-97d0-5d8c7aa60330.html': '’99/’97 downs ’02, 44-35: ’95 set to challenge ’99/’97 for title',
  'https://www.guamsportsnetwork.com/2012/06-three-peat-champs/': '’06 THREE-PEAT CHAMPS',
  'https://www.guamsportsnetwork.com/2012/history-of-the-fd-alumni-basketball-tournament/': 'HISTORY OF THE FD ALUMNI TOURNAMENT',
  'https://www.guamsportsnetwork.com/2021/2006-brings-in-eighth-alumni-title-in-big-way/': '2006 BRINGS IN EIGHTH ALUMNI TITLE IN BIG WAY',
  'https://www.guamsportsnetwork.com/2017/estella-hits-game-winner-give-0204-fd-alumni-title/': 'ESTELLA HITS GAME WINNER TO GIVE 02/04 FD ALUMNI TITLE',
}

export function pressStories(articles?: Article[] | null) {
  return (articles || [])
    .filter((article) => !isTicketListing(article) && !deadStories.has(article.url))
    .map((article) => ({ ...article, title: ownHeadlines[article.url] || article.title, publishedAt: storyDates[article.url] || article.publishedAt }))
}

const twoDigits = (value: string) => value.slice(-2).padStart(2, '0')

/**
 * Whether a story's headline or summary names the class: "Class of 2006", "'06",
 * "02/04", or "2006" on its own in a season that isn't 2006. Written without
 * lookbehind, which older iPhones can't read.
 */
export function namesClass(article: Pick<Article, 'title' | 'excerpt' | 'tournamentYear' | 'publishedAt'>, key: string, year: number) {
  const text = spellOutTeamNames(`${article.title} ${article.excerpt || ''}`).replace(/[‘’`]/g, "'")
    .replace(/(^|\D)\d{1,2}:[0-5]\d(?!\d)(?:[/–-]\d{1,2}(?::[0-5]\d)?(?!\d))?/g, '$1 ') // a time: "4:30/5 p.m." isn't the Class of 2005, and "1989:37" is a score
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
