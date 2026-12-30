import { listingFacts, listingOver } from './fundraisers'
import { seasonOver, type Offer, type Season } from './payRule'
import { fundraiserOver } from './season'
import type { ClassCohort, HafapassEventSummary, HostCampaignStatus, PublicCampaignEvent, PublicTicketFundraiserItem, Tournament } from './types'
import { safeHttpsHref } from './urls'

type Campaign = { status: HostCampaignStatus; tournament?: Season }

/**
 * Can this host year still take money? The same statuses the tickets API sells
 * for, until its tournament is over. An archived year stays readable, and asks
 * for nothing.
 */
export function campaignOpen(campaign?: Campaign | null, tournament: Season = campaign?.tournament, now = Date.now()) {
  return (campaign?.status === 'active' || campaign?.status === 'closing') && !seasonOver(tournament, now)
}

/**
 * The season's tournament, when it is this host class's own. Until organizers
 * publish a new season it can still be last year's, whose end closes nothing.
 */
export function ownTournament(tournament?: Tournament | null, hostClass?: ClassCohort | null) {
  return tournament?.hostClassCohortId && tournament.hostClassCohortId === hostClass?.id ? tournament : null
}

/** What everything a host class sells shares: its own tournament, and a year that is still open. The rule compares that tournament with the one the site is on. */
export type Selling = Pick<Offer, 'season' | 'open'>
export const sellingFor = (campaign?: Campaign | null): Selling => ({ season: campaign?.tournament, open: campaignOpen(campaign) })

/** Giving online, for the rule in lib/payRule. */
export function givingOffer(campaign?: (Campaign & { donationUrl: string | null }) | null): Offer {
  return { season: campaign?.tournament, open: campaignOpen(campaign), href: safeHttpsHref(campaign?.donationUrl) }
}

export type SaleLink = Offer & {
  label: string
  /** It sells tickets. The other kind is the golf site, or giving. */
  buy: boolean
}

/** Organizers tied this event to a HåfaPass listing, whether or not the listing came with the answer. */
export function soldOnHafapass(event: Pick<PublicCampaignEvent, 'hafapass' | 'hafapassEventId' | 'hafapassEventSlug'>) {
  return Boolean(event.hafapass || event.hafapassEventId || event.hafapassEventSlug)
}

/**
 * Where an event's button goes. An event linked to HåfaPass always goes to its
 * listing, and never to an older address typed in by hand. Which of the two it is
 * comes from how the event is linked, never from how an address looks.
 */
export function eventSale(event: PublicCampaignEvent, { season, open }: Selling): SaleLink | null {
  const golf = event.kind === 'golf'
  const { hafapass } = event
  if (soldOnHafapass(event)) {
    if (!hafapass) return null
    const { onSale } = listingFacts(hafapass, { fresh: !hafapass.stale, over: fundraiserOver(event) })
    return { href: safeHttpsHref(hafapass.buyUrl), season, open: open && onSale && event.status !== 'sold_out', buy: true, label: event.ctaLabel || (hafapass.isPass ? 'Get a pass' : 'Buy tickets') }
  }
  return { href: safeHttpsHref(event.externalUrl), season, open: open && event.status === 'open' && !fundraiserOver(event), buy: true, label: event.ctaLabel || (golf ? 'Register for golf' : 'Buy tickets') }
}

/**
 * The golf tournament's own site. The address on file can be a registration page,
 * so it is used whole only for an outing that is open (`registering`). Until then
 * this is the site's home page, as information.
 */
export function golfSite(golfUrl: string | null | undefined, { season, open }: Selling, registering = false): SaleLink {
  const site = safeHttpsHref(golfUrl)
  return { href: site && (registering ? site : new URL('/', site).href), season, open, buy: false, label: 'Golf tournament site' }
}

export function listingSale(listing: HafapassEventSummary, { season, open }: Selling, stale: boolean): SaleLink {
  const { onSale } = listingFacts(listing, { fresh: !stale })
  return { href: safeHttpsHref(listing.buyUrl), season, open: open && onSale, buy: true, label: listing.isPass ? 'Get a pass' : 'Buy tickets' }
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
export function ticketItemSale(item: PublicTicketFundraiserItem, { season, open }: Selling): SaleLink | null {
  if (!isListingOnly(item)) return null
  const { onSale } = listingFacts(item, { fresh: !item.stale })
  return { href: safeHttpsHref(item.buyUrl), season, open: open && onSale && item.status === 'open', buy: true, label: 'Buy tickets' }
}
