import { formatGuamTime } from './datetime'
import type { HafapassTicketState, PublicCampaignEvent } from './types'

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0 })
const eventKinds: Record<PublicCampaignEvent['kind'], string> = {
  fundraiser: 'Fundraiser', host_night: 'Host night', golf: 'Golf tournament',
  merch_drop: 'Merch drop', meeting: 'Meeting', other: 'Community event',
}
const ticketLabels: Record<HafapassTicketState, string> = {
  on_sale: 'Tickets on sale', sold_out: 'Sold out', upcoming: 'Tickets soon',
  sales_ended: 'Sales ended', cancelled: 'Cancelled',
}

export function ticketStateLabel(state: HafapassTicketState) {
  return ticketLabels[state]
}

const whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

/** Meter totals, in whole dollars. */
export function wholeDollars(cents: number) {
  return whole.format(cents / 100)
}

export function formatTicketPrice(cents: number | null) {
  if (cents == null) return null
  return cents <= 0 ? 'Free' : `From ${currency.format(cents / 100)}`
}

export function isClosedFundraiser(event: PublicCampaignEvent) {
  return event.status === 'completed' || event.status === 'cancelled'
}

export function eventKindLabel(kind: PublicCampaignEvent['kind']) {
  return eventKinds[kind]
}

export type FundraiserStatusTone = 'completed' | 'cancelled' | 'live' | 'upcoming'

export function fundraiserStatus(event: PublicCampaignEvent): { label: string; tone: FundraiserStatusTone; price: string | null } {
  const hp = event.hafapass
  const ticketState = hp && (!hp.stale || hp.ticketState === 'cancelled') ? hp.ticketState : undefined
  const completed = event.status === 'completed'
  const cancelled = event.status === 'cancelled' || ticketState === 'cancelled'
  const label = completed ? 'Completed'
    : cancelled ? 'Cancelled'
    : ticketState === 'on_sale' ? 'Tickets on sale'
    : event.status === 'sold_out' || ticketState === 'sold_out' ? 'Sold out'
    : 'Upcoming'
  const tone: FundraiserStatusTone = completed ? 'completed' : cancelled ? 'cancelled' : ticketState === 'on_sale' ? 'live' : 'upcoming'
  const price = !completed && !cancelled && hp && !hp.stale ? formatTicketPrice(hp.minAllInPriceCents) : null
  return { label, tone, price }
}

const guamParts = new Intl.DateTimeFormat('en-US', { timeZone: 'Pacific/Guam', day: 'numeric', month: 'short', year: 'numeric', weekday: 'short' })
const monthAbbrev: Record<string, string> = {
  january: 'Jan', february: 'Feb', march: 'Mar', april: 'Apr', may: 'May', june: 'Jun',
  july: 'Jul', august: 'Aug', september: 'Sep', october: 'Oct', november: 'Nov', december: 'Dec',
}

export type DateStamp = {
  /** Big scoreboard line: a day number, a month, or a season. */
  main: string
  /** Small line under it: month and year, or the year alone. */
  sub: string | null
  /** Anything the organizers added after the date (time, "Date TBA", "Design & drop TBA"). */
  detail: string | null
  /** Machine-readable date when the start is known. */
  dateTime: string | null
}

/**
 * Turns an event's start (or the organizers' free-text date label) into a
 * scoreboard-style stamp: "20 / Nov 2026", or "Spring / 2027" when only a
 * season is known, so the list never leads with "TBA".
 */
export function fundraiserDateStamp(event: Pick<PublicCampaignEvent, 'startsAt' | 'dateLabel'> & { hafapass?: PublicCampaignEvent['hafapass'] }): DateStamp {
  const start = event.startsAt || event.hafapass?.startsAt || null
  const startMs = start ? Date.parse(start) : Number.NaN
  if (start && Number.isFinite(startMs)) {
    const parts = Object.fromEntries(guamParts.formatToParts(new Date(startMs)).map((part) => [part.type, part.value]))
    return {
      main: parts.day,
      sub: `${parts.month} ${parts.year}`,
      detail: `${parts.weekday} · ${formatGuamTime(start)}`,
      dateTime: start,
    }
  }

  const label = (event.dateLabel || '').trim()
  if (!label) return { main: 'TBA', sub: null, detail: null, dateTime: null }

  const cleaned = label.replace(/^target:\s*/i, '')
  const [lead, ...rest] = cleaned.split(/\s+·\s+|\s*\(/)
  const detail = rest.join(' · ').replace(/\)\s*$/, '').trim() || null
  const years = lead.match(/\b(?:19|20)\d{2}\b/g) || []
  if (years.length > 1) return { main: lead, sub: null, detail, dateTime: null }
  const year = years[0] || null
  const withoutYear = (year ? lead.replace(year, '') : lead).replace(/[,\s]+$/, '').trim()
  const main = withoutYear
    .split(/(\s+[–-]\s+)/)
    .map((word) => monthAbbrev[word.toLowerCase()] || word)
    .join('')
  return { main: main || year || lead, sub: main ? year : null, detail, dateTime: null }
}

/** "December 2026 · Design & Drop TBA" without the asides, for a sentence. */
export function plannedFor(dateLabel?: string | null) {
  return (dateLabel || '').replace(/^target:\s*/i, '').split(/\s+·\s+|\s*\(/)[0]
}

/** "Guam Golf Course (TBA)" is a placeholder, not a place. */
export function venueName(venue?: string | null) {
  if (!venue || !/\bTB[AD]\b/i.test(venue)) return venue || null
  return /course/i.test(venue) ? 'Course to be announced' : 'Place to be announced'
}

/**
 * "Two Pints, One Purpose — Antigu Brewery × FDMS '17" is a name and who it was
 * with. The name is the headline; the rest goes on the line below.
 */
export function eventTitle(title: string): { name: string; partner: string | null } {
  const [name, ...rest] = title.split(/\s+—\s+/)
  return { name, partner: rest.join(' — ') || null }
}

/** Until golf registration opens, the link is only a look at the golf site. */
export function golfLabel(event: Pick<PublicCampaignEvent, 'kind' | 'status'>) {
  return event.kind === 'golf' && event.status !== 'open' ? 'Golf tournament site' : null
}
