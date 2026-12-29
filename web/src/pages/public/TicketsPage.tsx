import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { eventKindLabel, eventTitle, formatTicketPrice, ticketStateLabel } from '../../lib/fundraisers'
import { Band, Loading, More, Out, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { JustClosed, PayButton } from '../../components/public/PayButton'
import { NotYet } from '../../components/public/NotYet'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { formatGuamDateTime } from '../../lib/datetime'
import { readIsCurrent, readIsStale, useAskAgain, useAsync, useRefresh } from '../../lib/hooks'
import { listingSale, ownTournament, ticketItemSale } from '../../lib/openNow'
import { fundraiserOver, tournamentPhase } from '../../lib/season'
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

export function TicketsPage() {
  const { siteMode } = useSiteMode()
  const [searchParams] = useSearchParams()
  const campaignSlug = searchParams.get('campaignSlug')
  const rawYear = searchParams.get('year')
  const year = rawYear && /^\d{4}$/.test(rawYear) ? Number(rawYear) : null
  const queryKey = JSON.stringify({ campaignSlug, year })
  const retryCountRef = useRef(0)
  const page = useAsync(
    async () => ({ queryKey, payload: await api.publicTickets({ campaignSlug, year }) }),
    [queryKey],
  )
  const { data: rawData, loading, error, reload } = page
  useRefresh(page)
  const { check, closed } = useAskAgain(page, ({ payload }) => payload)
  const data = rawData?.queryKey === queryKey ? rawData.payload : null
  // The tickets API already leaves out archived host years. This read has to be fresh, and the host's own tournament not over.
  const seasonOpen = (payload: PublicTicketsResponse | null) => {
    const host = siteMode.hostCampaign?.slug === payload?.campaign?.slug ? siteMode.hostCampaign?.hostClass : null
    return tournamentPhase(campaignSlug || year ? payload?.tournament : ownTournament(payload?.tournament, host)) !== 'after'
  }
  const selling = readIsCurrent(page, data) && seasonOpen(data)
  const allTickets = safeHttpsHref(data?.campaign?.allTicketsUrl)
  const { passes = [], gameNights = [], otherEvents = [], fundraiserEvents = [] } = data || {}
  const upcoming = fundraiserEvents.filter((item) => !isClosed(item) && !fundraiserOver(item))
  const recap = siteMode.mode === 'tournament_recap'
  const hasTournamentListings = passes.length > 0 || gameNights.length > 0 || otherEvents.length > 0
  // Beside game tickets, only fundraisers with something to buy. Until those are listed, whatever is next.
  const fundraisers = hasTournamentListings ? upcoming.filter((item) => safeHttpsHref(item.buyUrl) || item.ticketState) : upcoming.slice(0, 3)
  const listingsAvailable = Boolean(data?.hafapass?.available)
  const stale = Boolean(data?.hafapass?.stale)
  const onSale = tournamentListings(data).some((event) => listingSale(event, { open: selling, stale: event.stale ?? stale })?.buy)
  const recheck = (find: (fresh: PublicTicketsResponse, open: boolean) => string | null | undefined) => check(({ payload }) => find(payload, seasonOpen(payload)))
  const buyListing = (id: string) => recheck((fresh, open) => {
    const listing = tournamentListings(fresh).find((event) => event.id === id)
    const sale = listing && listingSale(listing, { open, stale: listing.stale ?? Boolean(fresh.hafapass?.stale), fallbackHref: safeHttpsHref(fresh.campaign?.allTicketsUrl) })
    return sale?.buy ? sale.href : null
  })
  const buyFundraiser = (id: string) => recheck((fresh, open) => {
    const item = fresh.fundraiserEvents?.find((event) => event.id === id)
    const sale = item && ticketItemSale(item, open, safeHttpsHref(fresh.campaign?.allTicketsUrl))
    return sale?.buy ? sale.href : null
  })
  const seeAll = () => recheck((fresh, open) => (
    tournamentListings(fresh).some((event) => listingSale(event, { open, stale: event.stale ?? Boolean(fresh.hafapass?.stale) })?.buy) ? safeHttpsHref(fresh.campaign?.allTicketsUrl) : null
  ))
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
    <>
      <PageTop
        title={data?.tournament ? `${data.tournament.year} tickets` : 'Tickets'}
        lead={hasTournamentListings ? 'Passes and nightly tickets are sold on HåfaPass.' : undefined}
        actions={hasTournamentListings && allTickets && (onSale ? <PayButton check={seeAll}>All tickets on HåfaPass</PayButton> : <Out href={allTickets}>View on HåfaPass</Out>)}
      >
        <JustClosed show={closed} />
      </PageTop>
      {loading && !data ? <Loading label="Loading tickets" />
        : error && !data ? <Band tone="wall"><Trouble title="Tickets didn’t load" onRetry={reload} action={<Out href={hafapassUrl}>Open HåfaPass</Out>}>{showDoors ? 'The door info below still applies.' : 'Check HåfaPass for tickets.'}</Trouble></Band>
        : (
          <>
            {readIsStale(page, data) && <StaleNote onRetry={reload}>Tickets couldn’t refresh. Check HåfaPass for the latest.</StaleNote>}
            {stale && hasTournamentListings && <p className="stale-note" role="status">Prices and availability may have changed. HåfaPass has the latest.</p>}
            {!hasTournamentListings && (
              <NotYet title={recap ? 'This tournament is over' : 'Game tickets aren’t listed yet'} photo="tickets" where={doorInfo.venue}>
                {recap ? 'Tickets for the next one will be listed here.' : 'Passes and nightly tickets are sold on HåfaPass. They’ll be listed here too.'}
              </NotYet>
            )}
            {passes.length > 0 && <Band tone="wall" title="Passes"><TicketRows events={passes} check={buyListing} stale={stale} open={selling} fallbackHref={allTickets} /></Band>}
            {gameNights.length > 0 && <Band tone="wall" title="One night"><TicketRows events={gameNights} check={buyListing} stale={stale} open={selling} fallbackHref={allTickets} /></Band>}
            {otherEvents.length > 0 && <Band tone="wall" title="Other tournament events"><TicketRows events={otherEvents} check={buyListing} stale={stale} open={selling} fallbackHref={allTickets} /></Band>}
            {fundraisers.length > 0 && (
              <Band tone="floor" title={hasTournamentListings ? 'Fundraisers' : 'Next fundraisers'} action={data?.campaign && <More to={`/host-year/${data.campaign.slug}`}>Every fundraiser</More>}>
                <ul className="ticket-rows">{fundraisers.map((item) => <FundraiserTicket key={item.id} item={item} check={() => buyFundraiser(item.id)} open={selling} fallbackHref={allTickets} />)}</ul>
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
    </>
  )
}

/** "Target: May 2027 (Date & Course TBA)" reads better as "May 2027, date and course to be announced". */
function plainDate(label?: string | null) {
  if (!label) return 'Date to be announced'
  const [when] = label.replace(/^target:\s*/i, '').split(/\s+·\s+|\s*\(/)
  return /\b(tba|tbd|target)\b/i.test(label) ? `${when}, final date to be announced` : label
}

function FundraiserTicket({ item, check, open, fallbackHref }: { check: () => Promise<string | null>; item: PublicTicketFundraiserItem; open: boolean; fallbackHref: string | null }) {
  const cancelled = item.ticketState === 'cancelled'
  const sale = ticketItemSale(item, open, fallbackHref)
  const fresh = !item.stale || cancelled ? item.ticketState : null
  const state = fresh === 'on_sale' && fundraiserOver(item) ? 'sales_ended' : fresh
  const price = item.stale || cancelled ? null : formatTicketPrice(item.minAllInPriceCents)
  const { name, partner } = eventTitle(item.title)
  return (
    <li className={cancelled ? 'ticket-row is-closed' : 'ticket-row'}>
      <div>
        <h3>{name}</h3>
        <p>{[partner || eventKindLabel(item.kind), item.startsAt ? formatGuamDateTime(item.startsAt) : plainDate(item.dateLabel), item.venueName && !/\bTBA\b/i.test(item.venueName) ? item.venueName : null].filter(Boolean).join('. ')}</p>
        {item.stale && <p className="ticket-stale">Check price and availability on HåfaPass</p>}
        {!item.id.startsWith('hp-') && <More to={`/fundraisers/${item.id}`}>Event details</More>}
      </div>
      <div className="ticket-buy">
        {price && <strong>{price}</strong>}
        {item.status === 'sold_out' ? <span className="ticket-state">Sold out</span> : state && state !== 'on_sale' && <span className="ticket-state">{ticketStateLabel(state)}</span>}
        {sale && (sale.buy ? <PayButton check={check}>{sale.label}</PayButton> : <Out href={sale.href}>{sale.label}</Out>)}
      </div>
    </li>
  )
}
