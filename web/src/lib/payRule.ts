import { tournamentPhase } from './season'
import type { Tournament } from './types'

/** How long an answer from the server is good enough to pay from. */
export const PAY_FRESH_MS = 120_000

export type Season = Pick<Tournament, 'id' | 'status' | 'startDate' | 'endDate'> | null | undefined

/** Something a page could link to that takes money or gets someone in. */
export type Offer = {
  href: string | null
  /** The tournament it belongs to. Null when nobody can say, and then there is no link. */
  season: Season
  /** The sale itself is on: the event, the game or giving, by its own status and dates. */
  open: boolean
  /** It has a day of its own, which counts in place of the tournament's last day. A game can be moved past it. */
  ownDate?: boolean
}

/**
 * How far to trust what a page shows.
 * `fresh`: the server said so within two minutes, on this connection.
 * `asking`: it was from the server, and is being asked again.
 * `old`: a saved copy, a failed refresh, or a phone that is offline.
 */
export type Freshness = 'fresh' | 'asking' | 'old'

const called = (season: Season) => season?.status === 'completed' || season?.status === 'cancelled'

/** Is this tournament done, by its status or its last day? */
export function seasonOver(season: Season, now = Date.now()) {
  return called(season) || tournamentPhase(season, now) === 'after'
}

/** Is this the tournament the site is on, which is the only one that sells? */
export function sellsNow(season: Season, selling: Season) {
  return Boolean(season && selling && season.id === selling.id)
}

/** Would there be a link, if we knew it still held? `selling` is the tournament the site is on. */
export function offerStands(offer: Offer | null | undefined, selling: Season): offer is Offer & { href: string } {
  if (!offer?.href || !offer.open || !sellsNow(offer.season, selling)) return false
  return offer.ownDate ? !called(offer.season) : !seasonOver(offer.season)
}

/**
 * The one rule for every link to a ticket, a sale or giving, on every page. It
 * needs an offer of the tournament now selling, a sale that is open, and an
 * answer from the server that is less than two minutes old. While that answer is
 * asked for again the page says it is checking. Otherwise there is no link.
 */
export function payLink(offer: Offer | null | undefined, { freshness, selling }: { freshness: Freshness; selling?: Season }): 'link' | 'checking' | 'none' {
  if (!offerStands(offer, selling) || freshness === 'old') return 'none'
  return freshness === 'fresh' ? 'link' : 'checking'
}
