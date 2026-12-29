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
  /** Titles that decided the tournament (not a Gold or Platinum bracket). */
  mainTitles: number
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
    mainTitles: titles.filter((record) => record.primary).length,
    finals: completed.filter((record) => keyParts(record.runnerUpKey).includes(key)),
    titleYears: [...new Set(titles.map((record) => record.year))],
  }
}

/** The other classes on a shared title: "2016", or "2001 and 2003". */
export function sharedWith(record: TournamentChampion, key: string) {
  const years = record.championComponents.filter((part) => part !== key).flatMap((part) => graduationYearForClassKey(part) ?? [])
  return years.length ? years.join(' and ') : null
}

/** "8-time champions", "2024 champions with 2016", "2-time Gold champions", or null. */
export function legacyHeadline({ mainTitles, titles, key }: ClassLegacy) {
  if (mainTitles > 1) return `${mainTitles}-time champions`
  const main = titles.find((record) => record.primary)
  if (main) return [`${main.year} champions`, sharedWith(main, key)].filter(Boolean).join(' with ')
  if (titles.length > 1) {
    const brackets = [...new Set(titles.map(bracketName))]
    return `${titles.length}-time ${brackets.length === 1 ? brackets[0] : 'division'} champions`
  }
  if (titles.length === 1) return `${bracketName(titles[0])} champions, ${titles[0].year}`
  return null
}

export function bracketName(record: Pick<TournamentChampion, 'bracket'>) {
  return { gold: 'Gold', maroon: 'Maroon', platinum: 'Platinum', overall: '', unknown: '' }[record.bracket]
}

/**
 * What the foot of a class banner says. Only main titles count toward "4-time";
 * shared titles name the other class, and other brackets get their own line.
 * A class with nothing on record hangs the school's name, not a blank.
 */
export function bannerFoot({ titles, key }: ClassLegacy): { headline: string; years: number[][]; notes: string[] } {
  const main = titles.filter((record) => record.primary)
  const side = titles.filter((record) => !record.primary)
  const counted = main.length ? main : side
  if (!counted.length) return { headline: 'Father Duenas', years: [], notes: ['Memorial School'] }
  const years = [...new Set(counted.map((record) => record.year))].sort((a, b) => a - b)
  const brackets = [...new Set(side.map((record) => bracketName(record)))]
  const name = main.length ? '' : brackets.length === 1 ? `${brackets[0]} ` : 'Division '
  const shared = counted.filter((record) => record.championComponents.length > 1)
  const partners = [...new Set(shared.flatMap((record) => record.championComponents.filter((part) => part !== key)))]
    .flatMap((part) => graduationYearForClassKey(part) ?? []).sort((a, b) => a - b).join(' and ')
  const half = Math.ceil(years.length / 2)
  return {
    headline: `${counted.length > 1 ? `${counted.length}-time ` : ''}${name}champions`.replace(/^\w/, (letter) => letter.toUpperCase()),
    years: years.length <= 4 ? [years] : [years.slice(0, half), years.slice(half)],
    notes: [
      partners && (shared.length === counted.length ? `with ${partners}` : `${shared.length} shared with ${partners}`),
      main.length > 0 && side.length > 0 && side.map((record) => `${bracketName(record)} ${record.year}`).reverse().join(', '),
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
