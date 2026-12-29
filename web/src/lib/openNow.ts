import { listingFacts } from './fundraisers'
import { fundraiserOver, tournamentPhase } from './season'
import type { ClassCohort, HafapassEventSummary, HostCampaignStatus, PublicCampaignEvent, PublicTicketFundraiserItem, Tournament } from './types'
import { safeHttpsHref } from './urls'

type Dates = Pick<Tournament, 'startDate' | 'endDate'> | null

/**
 * Can this host year still take money? The same statuses the tickets API sells
 * for, until its tournament is over. An archived year stays readable, and asks
 * for nothing.
 */
export function campaignOpen(campaign?: { status: HostCampaignStatus; tournament?: Dates } | null, tournament: Dates | undefined = campaign?.tournament, now = Date.now()) {
  if (campaign?.status !== 'active' && campaign?.status !== 'closing') return false
  return tournamentPhase(tournament, now) !== 'after'
}

/**
 * The season's tournament, when it is this host class's own. Until organizers
 * publish a new season it can still be last year's, whose end closes nothing.
 */
export function ownTournament(tournament?: Tournament | null, hostClass?: ClassCohort | null) {
  return tournament?.hostClassCohortId && tournament.hostClassCohortId === hostClass?.id ? tournament : null
}

/**
 * Where people can give today, or null. `current` is false for a saved copy or a
 * failed refresh: the organizers may have closed giving since.
 */
export function givingHref(campaign: { status: HostCampaignStatus; donationUrl: string | null; tournament?: Dates } | null | undefined, { current, tournament }: { current: boolean; tournament?: Dates }) {
  return current && campaignOpen(campaign, tournament) ? safeHttpsHref(campaign!.donationUrl) : null
}

/** A giving link is on file, but we can't tell if it still stands. */
export function givingUnchecked(campaign: { status: HostCampaignStatus; donationUrl: string | null; tournament?: Dates } | null | undefined, { current, tournament }: { current: boolean; tournament?: Dates }) {
  return !current && Boolean(givingHref(campaign, { current: true, tournament }))
}

export type SaleLink = {
  href: string
  label: string
  /** We can say it is on sale right now. */
  buy: boolean
  /** The organizers' own page, which may take money. It needs data we just checked. HåfaPass speaks for itself. */
  own?: boolean
}

const onHafapass = (href: string | null) => Boolean(href && /(^|\.)hafapass\./i.test(new URL(href).hostname))
const hafapassLink = (href: string, buyLabel: string | null): SaleLink => ({ href, buy: Boolean(buyLabel), label: buyLabel || 'View on HåfaPass' })

/**
 * Where an event's button goes. HåfaPass is the only place that knows whether
 * its tickets are on sale, so an event linked to it always goes to its listing,
 * and never to an older address typed in by hand. An event organizers sell
 * themselves has a link only while the campaign and the event are open.
 */
export function eventSale(event: PublicCampaignEvent, open: boolean): SaleLink | null {
  if (event.status === 'completed' || event.status === 'cancelled') return null
  const golf = event.kind === 'golf'
  const { hafapass } = event
  if (hafapass || event.hafapassEventId || event.hafapassEventSlug) {
    const href = safeHttpsHref(hafapass?.buyUrl)
    if (!hafapass || !href || hafapass.ticketState === 'cancelled') return null
    const { onSale } = listingFacts(hafapass, { fresh: open && !hafapass.stale, over: fundraiserOver(event) })
    return hafapassLink(href, onSale && event.status !== 'sold_out' ? event.ctaLabel || (hafapass.isPass ? 'Get a pass' : 'Buy tickets') : null)
  }
  const href = safeHttpsHref(event.externalUrl)
  if (!href) return null
  if (onHafapass(href)) return hafapassLink(href, null)
  if (!open || fundraiserOver(event)) return null
  if (event.status === 'open') return { href, own: true, buy: true, label: event.ctaLabel || (golf ? 'Register for golf' : 'Buy tickets') }
  return golf && event.status === 'planned' ? { href, own: true, buy: false, label: 'Golf tournament site' } : null
}

export function listingSale(listing: HafapassEventSummary, { open, stale, fallbackHref = null }: { open: boolean; stale: boolean; fallbackHref?: string | null }): SaleLink | null {
  if (listing.ticketState === 'cancelled') return null
  const href = safeHttpsHref(listing.buyUrl)
  if (!href) return fallbackHref ? hafapassLink(fallbackHref, null) : null
  const { onSale } = listingFacts(listing, { fresh: open && !stale })
  return hafapassLink(href, onSale ? listing.isPass ? 'Get a pass' : 'Buy tickets' : null)
}

/** A row that is only on HåfaPass. The rest are the host class's own events. */
export const isListingOnly = (item: Pick<PublicTicketFundraiserItem, 'id'>) => item.id.startsWith('hp-')

/**
 * The tickets list doesn't say when a host class event's HåfaPass listing ends,
 * or whether an address on it is an old one. So it links to HåfaPass without
 * promising a sale, and the event's own page has the rest.
 */
export function ticketItemSale(item: PublicTicketFundraiserItem, open: boolean, fallbackHref: string | null = null): SaleLink | null {
  if (item.status === 'completed' || item.status === 'cancelled' || item.ticketState === 'cancelled') return null
  const address = safeHttpsHref(item.buyUrl)
  const href = isListingOnly(item) || onHafapass(address) ? address : null
  if (!href) return (item.ticketState || item.stale) && fallbackHref ? hafapassLink(fallbackHref, null) : null
  const { onSale } = listingFacts(item, { fresh: open && !item.stale })
  return hafapassLink(href, isListingOnly(item) && onSale ? 'Buy tickets' : null)
}
