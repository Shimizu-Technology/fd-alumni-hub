import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { fundraiserDateStamp, listingFacts, ticketStateLabel, wholeDollars } from '../../lib/fundraisers'
import { eventSale, givingOffer, golfSite, listingCanChange, listingSale, sellingFor, soldOnHafapass, type SaleLink, type Selling } from '../../lib/openNow'
import { EventRows, hasOpenDates } from '../../components/public/EventRows'
import { hostPhoto, MeterBand } from '../../components/public/HostSections'
import { Band, Empty, Loading, More, PageTop, Prose, StaleNote, Trouble } from '../../components/public/kit'
import { PayButton, PayLinks, SaleButton, useKeepChecking, usePayCheck, usePayLinks } from '../../components/public/PayLinks'
import { Photo } from '../../components/public/Photo'
import { api } from '../../lib/api'
import { formatGuamDate, formatGuamDateTime } from '../../lib/datetime'
import { formatTournamentWindow, isTentativeDateText } from '../../lib/games'
import { readIsStale, useAsync } from '../../lib/hooks'
import type { HafapassEventSummary, HostYearResponse, PublicCampaignPost } from '../../lib/types'
import { offerStands, sellsNow } from '../../lib/payRule'
import { fundraiserOver, planLapsed, tournamentPhase } from '../../lib/season'
import { safeHttpsHref } from '../../lib/urls'

export function HostYearPage() {
  const { slug } = useParams()
  const [searchParams] = useSearchParams()
  const rawYear = searchParams.get('year')
  const yearParam = !slug && rawYear && /^\d{4}$/.test(rawYear) ? Number(rawYear) : undefined
  const queryKey = JSON.stringify({ slug: slug || '', year: yearParam ?? '' })
  const page = useAsync(
    async () => ({ queryKey, payload: await api.publicHostYear({ slug: slug || undefined, year: yearParam }) }),
    [queryKey],
  )
  const { data: rawData, loading, error, errorStatus, reload } = page
  const data = rawData?.queryKey === queryKey ? rawData.payload : null
  const check = usePayLinks(page, data)

  if (loading && !data) return <><PageTop title="Host class and fundraisers" /><Loading label="Loading the host class page" /></>
  if (data) return <PayLinks check={check}><HostYear data={data} stale={readIsStale(page, data)} onRetry={reload} /></PayLinks>

  return (
    <>
      <PageTop title="Host class and fundraisers" lead="Each year one class hosts the tournament." />
      <Band tone="wall">
        {errorStatus === 404 || !error
          ? <Empty title="No host class page here yet" action={<Link className="fd-btn" to="/history">See past tournaments</Link>}>The host class hasn’t published this page.</Empty>
          : <Trouble title="The fundraiser list didn’t load" onRetry={reload} action={<More to="/history">See past tournaments</More>} />}
      </Band>
    </>
  )
}

/** The host class's own HåfaPass page, while anything on it is on sale. */
function everyTicket({ events, hafapass }: HostYearResponse, selling: Selling): SaleLink {
  const sales = [...events.filter(soldOnHafapass).map((event) => eventSale(event, selling)), ...(hafapass?.events || []).map((event) => listingSale(event, selling, event.stale ?? hafapass.stale))]
  return { ...selling, href: safeHttpsHref(hafapass?.allTicketsUrl), open: sales.some((sale) => offerStands(sale, selling.season)), buy: true, label: 'Tickets on HåfaPass' }
}

/**
 * The golf site from the campaign's own settings, once people can sign up on it.
 * Golf has its own row on the page. An outing sold on HåfaPass is like any other
 * event there: the row leads to its page, and that to its listing. So the site
 * shows for an open outing that isn't, with the whole address on file, because
 * that can be the only place to sign up. With no outing listed it is the home page.
 */
function outingSite({ campaign, events }: HostYearResponse, selling: Selling): SaleLink {
  const outings = events.filter((event) => event.kind === 'golf')
  const registering = outings.some((event) => event.status === 'open' && !fundraiserOver(event) && !soldOnHafapass(event))
  return golfSite(campaign.golfUrl, { ...selling, open: selling.open && (registering || !outings.length) }, registering)
}

function HostYear({ data, stale, onRetry }: { data: HostYearResponse; stale: boolean; onRetry: () => void }) {
  const { freshness, selling: now } = usePayCheck()
  const { campaign, events, posts } = data
  const hafapass = { ...noHafapass, ...data.hafapass }
  const { hostClass, tournament } = campaign
  const photo = hostPhoto(hostClass, true)
  const cover = safeHttpsHref(campaign.heroImageUrl) || photo?.url
  // An archived year is over, whatever its dates say.
  const phase = campaign.status === 'archived' ? 'after' : tournamentPhase(tournament)
  const selling = sellingFor(campaign)
  const onSale = selling.open && sellsNow(selling.season, now)
  // A plan whose month went by without a date waits at the end of the list. After the tournament it drops off.
  const lapsed = events.filter((event) => planLapsed(event))
  const open = events.filter((event) => !fundraiserOver(event) && (phase !== 'after' || fundraiserDateStamp(event).dateTime)).concat(phase === 'after' ? [] : lapsed)
  const past = events.filter((event) => fundraiserOver(event) && !lapsed.includes(event)).reverse()
  const tentative = phase !== 'after' && phase !== 'during' && (isTentativeDateText(campaign.countdownLabel) || isTentativeDateText(tournament?.name))
  const golf = outingSite(data, selling)
  const allTickets = everyTicket(data, selling)
  const giving = givingOffer(campaign)
  const stands = (offer: SaleLink | typeof giving) => offerStands(offer, now)
  const main = freshness !== 'old' && [giving, allTickets].some(stands)
  // The buttons go when the site moves to another tournament. The page still has to read what that one sells.
  useKeepChecking([giving, allTickets, golf].some((offer) => offerStands(offer, selling.season)))
  const { meter } = campaign

  return (
    <>
      <PageTop
        title={hostClass ? phase === 'after' ? `The ${hostClass.displayName} hosted.` : `The ${hostClass.displayName} is hosting.` : campaign.title}
        lead={tournament ? `${tournament.year} tournament: ${formatTournamentWindow(tournament)}${tentative ? ', tentative' : ''}` : undefined}
        media={cover && <Photo url={cover} ratio="3 / 2" eager sizes="(min-width: 900px) 46vw, 100vw" credit={cover === photo?.url ? photo?.credit : null} />}
        actions={([giving, allTickets, golf].some(stands) || open.length > 0) && (
          <>
            <PayButton offer={giving}>Give online</PayButton>
            <SaleButton className={stands(giving) ? 'fd-link' : 'fd-btn'} sale={allTickets} />
            {open.length > 0 && <a className={main ? 'fd-btn fd-btn--line' : 'fd-btn'} href="#upcoming-fundraisers">See what’s coming up</a>}
            <SaleButton className="fd-link" sale={golf} />
          </>
        )}
      >
        {meter.enabled && meter.goalCents > 0 && (
          <p className="raised-line"><a href="#raised"><strong>{wholeDollars(meter.raisedCents)}</strong> of {wholeDollars(meter.goalCents)} raised</a></p>
        )}
      </PageTop>
      {stale && <StaleNote onRetry={onRetry}>This page couldn’t refresh. You’re seeing the last copy.</StaleNote>}

      <Band tone="wall" id="upcoming-fundraisers" title={phase === 'after' && !open.length ? 'That’s a wrap' : 'Coming up'}>
        {open.length ? (
          <>
            <EventRows events={open} open={onSale} watch={selling.open} />
            {hasOpenDates(open) && <p className="event-legend">Dashed dates aren’t final yet. Open a row for details.</p>}
          </>
        ) : <p className="fd-lead">{phase === 'after' ? 'The tournament is over. Thank you to everyone who came out.' : 'Nothing is scheduled right now. New dates are listed here first.'}</p>}
      </Band>

      <MeterBand meter={campaign.meter} giving={giving} hostName={hostClass?.displayName} fundraisersTo={open.length ? '#upcoming-fundraisers' : null} instructions={phase === 'after' ? null : campaign.donationInstructions} over={phase === 'after'} />

      {past.length > 0 && <Band tone="wall" id="earlier-fundraisers" title="Earlier fundraisers"><EventRows events={past} open={onSale} watch={selling.open} /></Band>}

      {hafapass.events.length > 0 && (
        <Band tone="paint" title="More on HåfaPass" lead={hafapass.stale ? 'Prices and availability may have changed. HåfaPass has the latest.' : undefined}>
          <TicketRows events={hafapass.events} stale={hafapass.stale} selling={selling} />
        </Band>
      )}

      {posts.length > 0 && (
        <Band tone="night" id="updates" title={hostClass ? `From the ${hostClass.displayName}` : 'From the host class'}>
          <div className="post-list">{posts.map((post) => <Post key={post.id} post={post} />)}</div>
        </Band>
      )}
    </>
  )
}

const noHafapass: HostYearResponse['hafapass'] = { available: false, stale: false, fetchedAt: null, allTicketsUrl: null, events: [] }

function Post({ post }: { post: PublicCampaignPost }) {
  const asked = useLocation().hash === `#post-${post.id}`
  const [first, ...rest] = post.body.split(/\n{2,}/)
  return (
    <article className="post" id={`post-${post.id}`}>
      <p className="post-date">{post.publishedAt ? formatGuamDate(post.publishedAt) : ''}{post.authorName ? `, ${post.authorName}` : ''}</p>
      <div>
        <h3 className="fd-h3">{post.title}</h3>
        <Prose>{first}</Prose>
        {rest.length > 0 && <details className="fd-details" open={asked || undefined}><summary>Read the rest</summary><Prose>{rest.join('\n\n')}</Prose></details>}
      </div>
    </article>
  )
}

/** Tickets sold on HåfaPass. Price and state are only shown while they are fresh. */
export function TicketRows({ events, stale = false, selling }: { events: HafapassEventSummary[]; stale?: boolean; selling: Selling }) {
  const { freshness, selling: now } = usePayCheck()
  const open = selling.open && sellsNow(selling.season, now) && freshness === 'fresh'
  useKeepChecking(selling.open && events.some(listingCanChange))
  return (
    <ul className="ticket-rows">
      {events.map((event) => {
        const old = event.stale ?? stale
        const { state, price } = listingFacts(event, { fresh: open && !old })
        const closed = state === 'cancelled' || state === 'sales_ended' || state === 'sold_out'
        const sale = listingSale(event, selling, old)
        return (
          <li key={event.id} className={closed ? 'ticket-row is-closed' : 'ticket-row'}>
            <div>
              <h3>{event.title}</h3>
              <p>{[event.startsAt ? formatGuamDateTime(event.startsAt) : 'Dates on HåfaPass', event.venueName].filter(Boolean).join(' · ')}</p>
              {event.shortDescription && <p>{event.shortDescription}</p>}
              {old && !state && <p className="ticket-stale">Check price and availability on HåfaPass</p>}
            </div>
            <div className="ticket-buy">
              {price && <strong>{price}</strong>}
              {state && state !== 'on_sale' && <span className="ticket-state">{ticketStateLabel(state)}</span>}
              <SaleButton sale={sale} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
