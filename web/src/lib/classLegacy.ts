import { plainStats } from './gameView'
import { canonicalClassKey } from './history'
import { staticChampionRecords } from './staticChampions'
import { classKeyForGraduationYear, graduationYearForClassKey } from './classes'
import type { TournamentChampion } from './types'

/** Classes this far back have played in the tournament (the Class of '65 did in 2014). */
export const FIRST_CLASS_YEAR = 1960

export type ClassLegacy = {
  year: number
  key: string
  /** Every completed title the class is credited with, newest first. */
  titles: TournamentChampion[]
  /** Finals the class lost, newest first. */
  finals: TournamentChampion[]
  titleYears: number[]
}

const archive = staticChampionRecords()

function slotKey(record: TournamentChampion) {
  const bracket = record.bracket === 'unknown' ? 'overall' : record.bracket
  return `${record.year}/${record.editionLabel || ''}/${bracket}`
}

/** The bundled archive, with live records replacing the matching year and bracket. */
export function mergeChampionRecords(live: TournamentChampion[] = []) {
  const liveSlots = new Set(live.map(slotKey))
  return [...archive.filter((record) => !liveSlots.has(slotKey(record))), ...live]
    .sort((a, b) => b.year - a.year || Number(b.primary) - Number(a.primary) || a.position - b.position)
}

function keyParts(value?: string | null) {
  return canonicalClassKey(value).split('/').filter((part) => /^\d{2}$/.test(part))
}

export function classLegacy(year: number, records: TournamentChampion[]): ClassLegacy {
  const key = classKeyForGraduationYear(year)
  const completed = records.filter((record) => record.status === 'completed')
  const titles = completed.filter((record) => record.championComponents.includes(key))
  return {
    year,
    key,
    titles,
    finals: completed.filter((record) => keyParts(record.runnerUpKey).includes(key)),
    titleYears: [...new Set(titles.map((record) => record.year))],
  }
}

/** The other classes on a shared title: "2016", or "2001 and 2003". */
export function sharedWith(record: TournamentChampion, key: string) {
  const years = record.championComponents.filter((part) => part !== key).flatMap((part) => graduationYearForClassKey(part) ?? [])
  return years.length ? listed(years) : null
}

/**
 * Do Gold and Platinum wins count toward a class's number of titles? This one
 * line decides it for the banners, headlines, shared pictures and the leaders.
 */
const COUNT_DIVISION_TITLES = true

export function countsAsTitle(record: Pick<TournamentChampion, 'primary'>) {
  return COUNT_DIVISION_TITLES || record.primary
}

/** The titles behind a class's number. One that only won in Gold still gets credit for those. */
function countedTitles(titles: TournamentChampion[]) {
  const counted = titles.filter(countsAsTitle)
  return counted.length ? counted : titles
}

/** "8-time", "3-time Gold" or "Gold": what goes in front of "champions". */
function titleName(counted: TournamentChampion[]) {
  const brackets = [...new Set(counted.map(bracketName))]
  const name = counted.some((record) => record.primary) ? '' : brackets.length === 1 ? brackets[0] : 'division'
  return [counted.length > 1 && `${counted.length}-time`, name].filter(Boolean).join(' ')
}

/** "8-time champions", "2024 champions with 2016", "2-time Gold champions", or null. */
export function legacyHeadline({ titles, key }: ClassLegacy) {
  const counted = countedTitles(titles)
  if (!counted.length) return null
  const [only] = counted
  if (counted.length > 1) return `${titleName(counted)} champions`
  if (!only.primary) return `${titleName(counted)} champions, ${only.year}`
  return [`${only.year} champions`, sharedWith(only, key)].filter(Boolean).join(' with ')
}

/** "5 main titles, Gold 2018, Platinum 2026" for a class that has won in more than one division. */
export function titleBreakdown({ titles }: ClassLegacy) {
  const main = titles.filter((record) => record.primary).length
  const side = titles.filter((record) => !record.primary)
  if (!main || !side.length) return null
  return [`${main} main ${main === 1 ? 'title' : 'titles'}`, ...sideYears(side)].join(', ')
}

function sideYears(side: TournamentChampion[]) {
  return [...new Set(side.map(bracketName))].map((name) => ({ name, years: side.filter((record) => bracketName(record) === name).map((record) => record.year).sort((a, b) => a - b) }))
    .sort((a, b) => a.years[0] - b.years[0])
    .map(({ name, years }) => `${name} ${listed(years)}`)
}

/** When each division's titles start on record. A division can be older than its first recorded champion: Platinum had 2025 playoffs. */
export function divisionsBegan(records: TournamentChampion[]) {
  const first = (['gold', 'platinum'] as const).flatMap((bracket) => {
    const years = records.filter((record) => record.bracket === bracket && !record.primary).map((record) => record.year)
    return years.length ? [{ name: bracketName({ bracket }), year: Math.min(...years) }] : []
  })
  return first.length ? `On record, ${first.map(({ name, year }, index) => `${name} ${index ? '' : 'titles start '}in ${year}`).join(' and ')}.` : null
}

export function titleRule() {
  return `A shared title counts for each class on the team. ${COUNT_DIVISION_TITLES ? 'Gold and Platinum titles count too.' : 'Only the main title counts here, not Gold or Platinum.'}`
}

/** "2016", "2001 and 2003", "1999, 2001 and 2002". */
function listed(items: number[]) {
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items.join('')
}

export function bracketName(record: Pick<TournamentChampion, 'bracket'>) {
  return { gold: 'Gold', maroon: 'Maroon', platinum: 'Platinum', overall: '', unknown: '' }[record.bracket]
}

/**
 * What the foot of a class banner says: how many titles, their years, who they
 * were shared with, and which were Gold or Platinum.
 * A class with nothing on record hangs the school's name, not a blank.
 */
export function bannerFoot({ titles, key }: ClassLegacy): { headline: string; years: number[][]; notes: string[] } {
  const counted = countedTitles(titles)
  if (!counted.length) return { headline: 'Father Duenas', years: [], notes: ['Memorial School'] }
  const side = titles.filter((record) => !record.primary)
  const years = [...new Set(counted.map((record) => record.year))].sort((a, b) => a - b)
  const shared = counted.filter((record) => record.championComponents.length > 1)
  const partners = listed([...new Set(shared.flatMap((record) => record.championComponents.filter((part) => part !== key)))]
    .flatMap((part) => graduationYearForClassKey(part) ?? []).sort((a, b) => a - b))
  const half = Math.ceil(years.length / 2)
  return {
    headline: `${titleName(counted)} champions`.trim().replace(/^\w/, (letter) => letter.toUpperCase()),
    years: years.length <= 4 ? [years] : [years.slice(0, half), years.slice(half)],
    notes: [
      partners && (shared.length === counted.length ? `with ${partners}` : `${shared.length} shared with ${partners}`),
      side.length > 0 && side.length < titles.length && sideYears(side).join(', '),
    ].filter((note): note is string => Boolean(note)),
  }
}

/** Years inside the record that have no entry at all, so a page can say so. */
export function missingYears(records: TournamentChampion[]) {
  const years = new Set(records.map((record) => record.year))
  const first = Math.min(...years)
  const last = Math.max(...years)
  return Array.from({ length: Math.max(0, last - first) }, (_, index) => first + index).filter((year) => !years.has(year))
}

/** "Spring" or "Gold": what sets a record apart from the main title of its year. */
export function recordTag(record: Pick<TournamentChampion, 'bracket' | 'editionLabel' | 'primary'>) {
  return record.editionLabel || (record.primary ? '' : bracketName(record))
}

export function tidyScore(score?: string | null) {
  return score ? score.replace(/\s*[-–—]\s*/g, '–') : null
}

/** Short class name for tight rows: "2006", "2016/17", "99/01/03". */
export function shortClass(label?: string | null) {
  return (label || '').replace(/^class\s+of\s+/i, '').trim()
}

/** Player notes are typed in shorthand. "4 3PM; first class to…" reads as "4 threes. First class to…". */
export function tidyFeat(note?: string | null) {
  return plainStats(note || '').replace(/\ball 3 divisions & in 4 decades\b/, 'all three divisions, and the first with titles in four decades').replace(/\s&\s/g, ' and ')
    .split(/;\s*/).map((part) => part.trim()).filter(Boolean)
    .map((part, index) => (index ? part[0].toUpperCase() + part.slice(1) : part)).join('. ')
}

/**
 * A record's note without the bookkeeping: how a fact was checked is for the
 * organizers. A final with no runner-up on file says so.
 */
export function publicNote(record: Pick<TournamentChampion, 'notes' | 'status' | 'runnerUpLabel'>) {
  const kept = (record.notes || '').split(/;\s*/)
    .filter((part) => part.trim() && !/\b(?:verified|confirmed) via\b|\bunrecorded\b/i.test(part))
    .map((part) => `${part.trim().replace(/\.$/, '')}.`)
  if (record.status === 'completed' && !record.runnerUpLabel) kept.push('Runner-up not on record.')
  return kept.join(' ') || null
}
