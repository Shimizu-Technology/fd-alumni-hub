import type { PublicCampaignEvent, Tournament } from './types'

const DAY = 86_400_000
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** Last month of a season, counted from 0. Winter runs past New Year, so it only ends with its year. */
const SEASONS: Record<string, number> = { spring: 5, summer: 8, fall: 10, autumn: 10, winter: 11 }

/** The moment a Guam calendar day ends. */
function endOfDay(date: string) {
  return Date.parse(`${date.slice(0, 10)}T00:00:00+10:00`) + DAY
}

function endOfMonth(year: number, month: number) {
  return Date.UTC(year, month + 1, 1) - 10 * 3_600_000
}

/** Where today falls against the tournament's own dates. */
export function tournamentPhase(tournament?: Pick<Tournament, 'startDate' | 'endDate'> | null, now = Date.now()): 'before' | 'during' | 'after' | null {
  const start = tournament?.startDate || tournament?.endDate
  const end = tournament?.endDate || tournament?.startDate
  if (!start || !end) return null
  if (now >= endOfDay(end)) return 'after'
  return now >= endOfDay(start) - DAY ? 'during' : 'before'
}

/** "December 2026" ends with the month, "Winter – Spring 2027" with the spring. Null when a label names no time. */
export function dateLabelEnd(label?: string | null) {
  const lead = (label || '').replace(/^target:\s*/i, '').split(/\s+·\s+|\s*\(/)[0]
  const year = Number(lead.match(/\b20\d{2}\b/g)?.at(-1))
  if (!year) return null
  const words = lead.toLowerCase().match(/[a-z]+/g) || []
  let month = -1
  for (const word of words) {
    const named = word.length >= 3 ? MONTHS.indexOf(word.slice(0, 3)) : -1
    if (SEASONS[word] !== undefined) month = SEASONS[word]
    else if (named >= 0 && MONTH_WORD.test(word)) month = named
  }
  if (month < 0) return endOfMonth(year, 11)
  const day = Number(lead.replace(/\b20\d{2}\b/g, '').match(/\b\d{1,2}\b/g)?.at(-1))
  return day ? Date.UTC(year, month, day + 1) - 10 * 3_600_000 : endOfMonth(year, month)
}
const MONTH_WORD = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/

/**
 * A fundraiser is over once organizers close it, or once its own date has gone
 * by, so nobody has to tidy the list for it to stay true.
 */
export function fundraiserOver(event: Pick<PublicCampaignEvent, 'status' | 'startsAt' | 'endsAt' | 'dateLabel'> & { hafapass?: PublicCampaignEvent['hafapass'] }, now = Date.now()) {
  if (event.status === 'completed' || event.status === 'cancelled') return true
  const starts = Date.parse(event.startsAt || event.hafapass?.startsAt || '')
  const ends = Date.parse(event.endsAt || event.hafapass?.endsAt || '')
  const end = Number.isFinite(ends) ? ends : Number.isFinite(starts) ? guamDayEnd(starts)
    // A label is only a plan. If organizers say it's open, it's open.
    : event.status === 'open' ? null : dateLabelEnd(event.dateLabel)
  return end !== null && now >= end
}

/**
 * Planned for a month that has gone by, with no date ever set. It didn't happen
 * as far as anyone has said, so it is neither coming up nor behind us.
 */
export function planLapsed(event: Parameters<typeof fundraiserOver>[0], now = Date.now()) {
  if (event.status !== 'planned' || event.startsAt || event.endsAt || event.hafapass?.startsAt) return false
  return fundraiserOver(event, now)
}

function guamDayEnd(moment: number) {
  return Math.floor((moment + 10 * 3_600_000) / DAY + 1) * DAY - 10 * 3_600_000
}

const MODE_KEY = 'fd-hub-season'

/** The last season this browser saw, so the first frame can match what loads. */
export function rememberMode(mode: string) {
  try { window.localStorage.setItem(MODE_KEY, mode) } catch { /* Private windows can refuse storage. */ }
}
export function rememberedMode() {
  try { return window.localStorage.getItem(MODE_KEY) } catch { return null }
}
