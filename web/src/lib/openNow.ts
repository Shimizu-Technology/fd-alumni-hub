import { listingFacts, listingOver } from './fundraisers'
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

const hafapassLink = (href: string, buyLabel: string | null): SaleLink => ({ href, buy: Boolean(buyLabel), label: buyLabel || 'View on HåfaPass' })

/** Organizers tied this event to a HåfaPass listing, whether or not the listing came with the answer. */
export function soldOnHafapass(event: Pick<PublicCampaignEvent, 'hafapass' | 'hafapassEventId' | 'hafapassEventSlug'>) {
  return Boolean(event.hafapass || event.hafapassEventId || event.hafapassEventSlug)
}

/**
 * Where an event's button goes. HåfaPass is the only place that knows whether
 * its tickets are on sale, so an event linked to it always goes to its listing,
 * and never to an older address typed in by hand. An event organizers sell
 * themselves has a link only while the campaign and the event are open. Which of
 * the two it is comes from how the event is linked, never from how an address looks.
 */
export function eventSale(event: PublicCampaignEvent, open: boolean): SaleLink | null {
  if (event.status === 'completed' || event.status === 'cancelled') return null
  const golf = event.kind === 'golf'
  const { hafapass } = event
  if (soldOnHafapass(event)) {
    const href = safeHttpsHref(hafapass?.buyUrl)
    if (!hafapass || !href || hafapass.ticketState === 'cancelled') return null
    const { onSale } = listingFacts(hafapass, { fresh: open && !hafapass.stale, over: fundraiserOver(event) })
    return hafapassLink(href, onSale && event.status !== 'sold_out' ? event.ctaLabel || (hafapass.isPass ? 'Get a pass' : 'Buy tickets') : null)
  }
  const href = safeHttpsHref(event.externalUrl)
  if (!href || !open || fundraiserOver(event)) return null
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

/**
 * A listing organizers can still reprice, pause or cancel: before its sale, during
 * it, or when its state is unknown. A page that shows one has to go on checking.
 */
export function listingCanChange(listing: Parameters<typeof listingOver>[0]) {
  return !['cancelled', 'sales_ended', 'sold_out'].includes(listing.ticketState || '') && !listingOver(listing)
}

/** The same for an event on the hub that is sold on HåfaPass. */
export function eventCanChange(event: PublicCampaignEvent) {
  return Boolean(event.hafapass && listingCanChange(event.hafapass)) && !fundraiserOver(event) && event.status !== 'sold_out'
}

/** A row that is only on HåfaPass. The rest are the host class's own events. */
export const isListingOnly = (item: Pick<PublicTicketFundraiserItem, 'id'>) => item.id.startsWith('hp-')

/**
 * Where a row on the tickets page sells, or null. The list gives a host class
 * event one address and doesn't say whose it is: when its HåfaPass listing has
 * none, it is whatever organizers typed in, which can be last year's event. So
 * only a row that is a HåfaPass listing itself links out. The rest lead to the
 * event's own page, which knows its listing.
 */
export function ticketItemSale(item: PublicTicketFundraiserItem, open: boolean, fallbackHref: string | null = null): SaleLink | null {
  if (!isListingOnly(item) || item.status === 'completed' || item.status === 'cancelled' || item.ticketState === 'cancelled') return null
  const address = safeHttpsHref(item.buyUrl)
  const href = address || fallbackHref
  if (!href) return null
  const { onSale } = listingFacts(item, { fresh: open && !item.stale })
  return hafapassLink(href, address && onSale ? 'Buy tickets' : null)
}
