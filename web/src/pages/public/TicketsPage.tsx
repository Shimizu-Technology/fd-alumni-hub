import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { eventKindLabel, eventTitle, listingFacts, ticketStateLabel } from '../../lib/fundraisers'
import { Band, Loading, More, Out, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { NotYet } from '../../components/public/NotYet'
import { PayLinks, SaleButton, useKeepChecking, usePayCheck, usePayLinks } from '../../components/public/PayLinks'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api, ApiError } from '../../lib/api'
import { formatGuamDateTime } from '../../lib/datetime'
import { readIsStale, useAsync } from '../../lib/hooks'
import { isListingOnly, listingCanChange, listingSale, ticketItemSale, type Selling } from '../../lib/openNow'
import { offerStands, seasonOver, sellsNow, type Season } from '../../lib/payRule'
import { isFromServer } from '../../lib/savedCopy'
import { fundraiserOver } from '../../lib/season'
import type { PublicTicketFundraiserItem, PublicTicketsResponse, TicketsDoorInfo } from '../../lib/types'
import { hafapassUrl } from '../../lib/site'
import { safeHttpsHref } from '../../lib/urls'
import { TicketRows } from './HostYearPage'

const FALLBACK_DOOR_INFO: TicketsDoorInfo = {
  venue: 'The Jungle — Father Dueñas Memorial School (Mangilao, Guam)',
  doorsOpenNote: 'Check the schedule and Today at The Jungle for nightly tip-off times and door-opening updates.',
  paymentNote: 'Advance digital tickets and tournament passes are sold online through HåfaPass. Check HåfaPass event listings or game-day notes for door admission details.',
  reentryNote: 'Keep your digital HåfaPass ticket ready at the entrance and follow FDAA staff guidance for re-entry.',
  tournamentYear: null,
}

const MAX_COLD_SNAPSHOT_RETRIES = 2
const COLD_SNAPSHOT_RETRY_DELAY_MS = 2_500
const isClosed = (item: PublicTicketFundraiserItem) => item.status === 'completed' || item.status === 'cancelled'

const tournamentListings = (data: PublicTicketsResponse | null) => [...(data?.passes || []), ...(data?.gameNights || []), ...(data?.otherEvents || [])]

/**
 * Whose tickets these are. The list says which tournament the site is on, even when
 * its host class belongs to another, so the host class is asked. That only happens
 * when something here is sold on HåfaPass, and never for a saved copy, which sells
 * nothing. If it can't be asked, the whole read has failed and is tried again.
 */
async function hostSeason(payload: PublicTicketsResponse): Promise<Season> {
  const listed = tournamentListings(payload).length > 0 || payload.fundraiserEvents?.some((item) => isListingOnly(item) || item.ticketState || item.stale)
  if (!payload.campaign || !listed || !isFromServer(payload)) return null
  try {
    return (await api.publicHostYear({ slug: payload.campaign.slug })).campaign?.tournament
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

export function TicketsPage() {
  const { siteMode } = useSiteMode()
  const [searchParams] = useSearchParams()
  const campaignSlug = searchParams.get('campaignSlug')
  const rawYear = searchParams.get('year')
  const year = rawYear && /^\d{4}$/.test(rawYear) ? Number(rawYear) : null
  const queryKey = JSON.stringify({ campaignSlug, year })
  const retryCountRef = useRef(0)
  const page = useAsync(
    async () => {
      const payload = await api.publicTickets({ campaignSlug, year })
      return { queryKey, payload, season: await hostSeason(payload) }
    },
    [queryKey],
  )
  const { data: rawData, loading, error, reload } = page
  const data = rawData?.queryKey === queryKey ? rawData.payload : null
  const check = usePayLinks(page, data)
  // The tickets API already leaves out archived host years. Both have to be the one the site is on: the list's tournament and the host class's.
  const ours = data && sellsNow(rawData?.season, data.tournament) ? data.tournament : null
  const selling: Selling = { season: ours, open: Boolean(data?.campaign) && !seasonOver(ours) && sellsNow(ours, check.selling) }
  const allTickets = safeHttpsHref(data?.campaign?.allTicketsUrl)
  const { passes = [], gameNights = [], otherEvents = [], fundraiserEvents = [] } = data || {}
  const upcoming = fundraiserEvents.filter((item) => !isClosed(item) && !fundraiserOver(item))
  const recap = siteMode.mode === 'tournament_recap'
  const hasTournamentListings = passes.length > 0 || gameNights.length > 0 || otherEvents.length > 0
  // Beside game tickets, only fundraisers with something to buy. Until those are listed, whatever is next.
  const fundraisers = hasTournamentListings ? upcoming.filter((item) => item.status === 'open' || item.ticketState || item.stale) : upcoming.slice(0, 3)
  const listingsAvailable = Boolean(data?.hafapass?.available)
  const stale = Boolean(data?.hafapass?.stale)
  const onSale = tournamentListings(data).some((event) => offerStands(listingSale(event, selling, event.stale ?? stale), check.selling))
  // Door rules make no sense until there is a ticket to bring.
  const showDoors = hasTournamentListings || (!data && siteMode.sections.tickets)
  const doorInfo = data?.doorInfo || FALLBACK_DOOR_INFO

  useEffect(() => {
    retryCountRef.current = 0
  }, [queryKey])

  useEffect(() => {
    // The first read can find HåfaPass's list still loading, whatever fundraisers are already listed.
    if (loading || error || !data || hasTournamentListings || !data.campaign || listingsAvailable) return undefined
    if (retryCountRef.current >= MAX_COLD_SNAPSHOT_RETRIES) return undefined
    const timer = window.setTimeout(() => {
      retryCountRef.current += 1
      void reload()
    }, COLD_SNAPSHOT_RETRY_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [loading, error, data, hasTournamentListings, listingsAvailable, reload, queryKey])

  return (
    <PayLinks check={check}>
      <PageTop
        title={data?.tournament ? `${data.tournament.year} tickets` : 'Tickets'}
        lead={hasTournamentListings ? 'Passes and nightly tickets are sold on HåfaPass.' : undefined}
        actions={onSale && allTickets && <SaleButton sale={{ ...selling, href: allTickets, buy: true, label: 'All tickets on HåfaPass' }} />}
      />
      {loading && !data ? <Loading label="Loading tickets" />
        : error && !data ? <Band tone="wall"><Trouble title="Tickets didn’t load" onRetry={reload} action={<Out href={hafapassUrl}>Open HåfaPass</Out>}>{showDoors ? 'The door info below still applies.' : 'Check HåfaPass for tickets.'}</Trouble></Band>
        : (
          <>
            {readIsStale(page, data) && <StaleNote onRetry={reload}>Tickets couldn’t refresh. Check HåfaPass for the latest.</StaleNote>}
            {stale && hasTournamentListings && <p className="stale-note" role="status">Prices and availability may have changed. <Out href={hafapassUrl}>HåfaPass has the latest</Out></p>}
            {!hasTournamentListings && (
              <NotYet title={recap ? 'This tournament is over' : 'Game tickets aren’t listed yet'} photo="tickets" where={doorInfo.venue}>
                {recap ? 'Tickets for the next one will be listed here.' : 'Passes and nightly tickets are sold on HåfaPass. They’ll be listed here too.'}
              </NotYet>
            )}
            {passes.length > 0 && <Band tone="wall" title="Passes"><TicketRows events={passes} stale={stale} selling={selling} /></Band>}
            {gameNights.length > 0 && <Band tone="wall" title="One night"><TicketRows events={gameNights} stale={stale} selling={selling} /></Band>}
            {otherEvents.length > 0 && <Band tone="wall" title="Other tournament events"><TicketRows events={otherEvents} stale={stale} selling={selling} /></Band>}
            {fundraisers.length > 0 && (
              <Band tone="floor" title={hasTournamentListings ? 'Fundraisers' : 'Next fundraisers'} action={data?.campaign && <More to={`/host-year/${data.campaign.slug}`}>Every fundraiser</More>}>
                <ul className="ticket-rows">{fundraisers.map((item) => <FundraiserTicket key={item.id} item={item} selling={selling} />)}</ul>
              </Band>
            )}
          </>
        )}
      {showDoors && <Band tone="paint" title="At the door">
        <dl className="fact-list">
          <div><dt>Where</dt><dd>{doorInfo.venue}</dd></div>
          <div><dt>Doors</dt><dd>{doorInfo.doorsOpenNote}</dd></div>
          <div><dt>Paying</dt><dd>{doorInfo.paymentNote}</dd></div>
          <div><dt>Coming back in</dt><dd>{doorInfo.reentryNote}</dd></div>
        </dl>
      </Band>}
    </PayLinks>
  )
}

/** "Target: May 2027 (Date & Course TBA)" reads better as "May 2027, date and course to be announced". */
function plainDate(label?: string | null) {
  if (!label) return 'Date to be announced'
  const [when] = label.replace(/^target:\s*/i, '').split(/\s+·\s+|\s*\(/)
  return /\b(tba|tbd|target)\b/i.test(label) ? `${when}, final date to be announced` : label
}

function FundraiserTicket({ item, selling }: { item: PublicTicketFundraiserItem; selling: Selling }) {
  const sale = ticketItemSale(item, selling)
  const { freshness } = usePayCheck()
  // Sold on HåfaPass, listed there alone or matched to a host class event. Either can be called off while someone looks at it.
  useKeepChecking(selling.open && !isClosed(item) && item.status !== 'sold_out' && (isListingOnly(item) || Boolean(item.ticketState || item.stale)) && listingCanChange(item))
  const { state, price: listed } = listingFacts(item, { fresh: selling.open && freshness === 'fresh' && !item.stale })
  // The list doesn't give the listing's own end for a host class event, so its price stays on its own page.
  const price = isListingOnly(item) ? listed : null
  const { name, partner } = eventTitle(item.title)
  return (
    <li className={state === 'cancelled' ? 'ticket-row is-closed' : 'ticket-row'}>
      <div>
        <h3>{name}</h3>
        <p>{[partner || eventKindLabel(item.kind), item.startsAt ? formatGuamDateTime(item.startsAt) : plainDate(item.dateLabel), item.venueName && !/\bTBA\b/i.test(item.venueName) ? item.venueName : null].filter(Boolean).join('. ')}</p>
        {item.stale && isListingOnly(item) && <p className="ticket-stale">Check price and availability on HåfaPass</p>}
        {!isListingOnly(item) && <More to={`/fundraisers/${item.id}`}>Event details</More>}
      </div>
      <div className="ticket-buy">
        {price && <strong>{price}</strong>}
        {item.status === 'sold_out' ? <span className="ticket-state">Sold out</span> : state && state !== 'on_sale' && <span className="ticket-state">{ticketStateLabel(state)}</span>}
        <SaleButton sale={sale} />
      </div>
    </li>
  )
}
