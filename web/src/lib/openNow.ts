import { fundraiserOver, tournamentPhase } from './season'
import type { CampaignEventKind, CampaignEventStatus, ClassCohort, HafapassEventSummary, HafapassTicketState, HostCampaignStatus, PublicCampaignEvent, PublicTicketFundraiserItem, Tournament } from './types'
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

type Sale = {
  url: string | null
  /** Listed on HåfaPass, which then has the only say on whether it is on sale. */
  listed: boolean
  state: HafapassTicketState | null
  stale: boolean
  /** The address is HåfaPass's, not the organizers' own page. */
  provider: boolean
  status: CampaignEventStatus
  kind?: CampaignEventKind
  ctaLabel?: string | null
  isPass?: boolean
  over: boolean
}

const passed = (moment?: string | null) => Date.parse(moment || '') <= Date.now()

/** A listing past its end, or past its night when it gives no end. A pass starts on the first night and covers the rest. */
export function listingOver(listing: Pick<HafapassEventSummary, 'startsAt' | 'endsAt' | 'isPass'>) {
  return passed(listing.endsAt) || (!listing.isPass && fundraiserOver({ status: 'open', startsAt: listing.startsAt, endsAt: listing.endsAt, dateLabel: null }))
}

export type SaleLink = { href: string; label: string; buy: boolean }

/**
 * The one rule for every ticket button. "Buy" needs a fresh HåfaPass listing
 * that is on sale, or an event organizers opened with their own link. Once an
 * event is matched to HåfaPass, that listing has the last word, even with no
 * address of its own. Any other link says what it is: a page to look at.
 */
function saleLink(sale: Sale, open: boolean): SaleLink | null {
  if (!sale.url || sale.status === 'completed' || sale.status === 'cancelled' || sale.state === 'cancelled') return null
  const selling = sale.listed ? sale.provider && !sale.stale && sale.state === 'on_sale' && sale.status !== 'sold_out' : sale.status === 'open'
  const buy = open && !sale.over && selling
  if (buy) return { href: sale.url, buy, label: sale.ctaLabel || (sale.isPass ? 'Get a pass' : sale.kind === 'golf' && !sale.listed ? 'Register for golf' : 'Buy tickets') }
  return { href: sale.url, buy, label: sale.provider ? 'View on HåfaPass' : sale.kind === 'golf' ? 'Golf tournament site' : 'Visit the event website' }
}

const onHafapass = (url: string | null) => Boolean(url && /(^|\.)hafapass\./i.test(new URL(url).hostname))

export function eventSale(event: PublicCampaignEvent, open: boolean) {
  const { hafapass } = event
  const listing = safeHttpsHref(hafapass?.buyUrl)
  const url = listing || safeHttpsHref(event.externalUrl)
  const provider = Boolean(listing) || onHafapass(url)
  return saleLink({
    url, provider, listed: Boolean(hafapass) || provider, state: hafapass?.ticketState ?? null, stale: Boolean(hafapass?.stale),
    status: event.status, kind: event.kind, ctaLabel: event.ctaLabel, over: fundraiserOver(event) || passed(hafapass?.endsAt),
  }, open)
}

export function ticketItemSale(item: PublicTicketFundraiserItem, open: boolean, fallbackHref: string | null = null) {
  const linked = Boolean(item.ticketState) || item.stale
  const url = safeHttpsHref(item.buyUrl) || (linked ? fallbackHref : null)
  // Without a listing address the API sends the organizers' own link, so the address says whose page it is.
  const provider = Boolean(url) && (url === fallbackHref || onHafapass(url))
  return saleLink({
    url, provider, listed: linked || provider, state: item.ticketState, stale: item.stale,
    status: item.status, kind: item.kind, ctaLabel: item.ctaLabel, over: fundraiserOver(item),
  }, open)
}

export function listingSale(listing: HafapassEventSummary, { open, stale, fallbackHref = null }: { open: boolean; stale: boolean; fallbackHref?: string | null }) {
  return saleLink({
    url: safeHttpsHref(listing.buyUrl) || fallbackHref, provider: true, listed: true, state: listing.ticketState, stale,
    status: 'open', isPass: listing.isPass, over: listingOver(listing),
  }, open)
}
