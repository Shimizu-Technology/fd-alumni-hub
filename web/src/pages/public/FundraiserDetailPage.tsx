import { Link, useParams } from 'react-router-dom'
import { eventKindLabel, eventTitle, fundraiserDateStamp, fundraiserStatus, isClosedFundraiser, plannedFor, venueName } from '../../lib/fundraisers'
import { Band, Empty, Loading, PageTop, Prose, StaleNote, Trouble } from '../../components/public/kit'
import { KeepChecking, PayLinks, SaleButton, usePayLinks } from '../../components/public/PayLinks'
import { Photo } from '../../components/public/Photo'
import { PhotoWall } from '../../components/public/PhotoWall'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { formatGuamDate, formatGuamTime } from '../../lib/datetime'
import { readIsStale, useAsync } from '../../lib/hooks'
import { eventCanChange, eventSale, golfSite, sellingFor, soldOnHafapass } from '../../lib/openNow'
import type { PublicCampaignEvent } from '../../lib/types'
import { offerStands, sellsNow } from '../../lib/payRule'
import { fundraiserOver, planLapsed } from '../../lib/season'
import { safeHttpsHref } from '../../lib/urls'
import { usePageTitle } from '../../lib/usePageTitle'

export function FundraiserDetailPage() {
  const { id = '' } = useParams()
  return <FundraiserDetail key={id} id={id} />
}

function FundraiserDetail({ id }: { id: string }) {
  const { siteMode } = useSiteMode()
  const page = useAsync(() => api.publicFundraiser(id), [id])
  const { data, loading, errorStatus, reload } = page
  const check = usePayLinks(page, data)
  usePageTitle(data?.event.title)

  const slug = data?.campaign.slug || siteMode.hostCampaign?.slug
  const back = { to: slug ? `/host-year/${encodeURIComponent(slug)}` : '/host-year', label: 'All fundraisers' }

  if (loading && !data) return <><PageTop title="Fundraiser" back={back} /><Loading label="Loading fundraiser" /></>
  if (!data || errorStatus === 404) {
    return (
      <>
        <PageTop title="Fundraiser" back={back} />
        <Band tone="wall">
          {errorStatus === 404
            ? <Empty title="Fundraiser not found" action={<Link className="fd-btn" to={back.to}>All fundraisers</Link>}>It may have been taken down, or the link may have changed.</Empty>
            : <Trouble title="This fundraiser didn’t load" onRetry={reload} />}
        </Band>
      </>
    )
  }

  const { event, campaign } = data
  const selling = sellingFor(campaign)
  const status = fundraiserStatus(event, selling.open && sellsNow(selling.season, check.selling) && check.freshness === 'fresh')
  const cover = safeHttpsHref(event.imageUrl)
  const photos = (event.recapPhotos || []).flatMap((photo) => {
    const url = safeHttpsHref(photo.url)
    return url && url !== cover ? [{ url, caption: photo.caption }] : []
  })
  const showRecap = Boolean(event.recapNotes || event.recapHighlights || event.raisedDisplay)
  const venue = venueName(event.venue || event.hafapass?.venueName)
  // Until golf registration opens, the golf site itself is all there is to look at.
  const planned = event.kind === 'golf' && event.status === 'planned' && !soldOnHafapass(event) && !fundraiserOver(event)
  const ticket = planned ? golfSite(campaign.golfUrl, selling) : eventSale(event, selling)
  const { name, partner } = eventTitle(event.title)
  const closed = isClosedFundraiser(event)

  return (
    <PayLinks check={check}>
      <KeepChecking when={selling.open && eventCanChange(event)} />
      <PageTop title={name} back={back} lead={partner || `${eventKindLabel(event.kind)}, ${campaign.hostClass?.displayName || campaign.title}`} />
      {readIsStale(page, data) && <StaleNote onRetry={reload}>This page couldn’t refresh. You’re seeing the last copy.</StaleNote>}
      <Band tone="wall">
        <div className={`event-detail${cover ? ' event-detail--cover' : ''}`}>
          <div>
            <dl className="fact-list fact-list--big">
              <div><dt>When</dt><dd><EventWhen event={event} /></dd></div>
              {venue && <div><dt>Where</dt><dd>{venue}</dd></div>}
              {status.label !== 'Upcoming' && <div><dt>Status</dt><dd>{status.label}</dd></div>}
              {status.price && <div><dt>Price</dt><dd>{status.price}</dd></div>}
              {event.raisedDisplay && <div><dt>Raised</dt><dd>{event.raisedDisplay}</dd></div>}
            </dl>
            {event.description && <Prose>{event.description}</Prose>}
            {!closed && event.hafapass?.stale && event.hafapass.availabilityLabel && <p className="ticket-stale">{event.hafapass.availabilityLabel}</p>}
            {offerStands(ticket, check.selling) && <div className="fd-actions"><SaleButton sale={ticket} className={ticket.buy ? 'fd-btn' : 'fd-btn fd-btn--line'} /></div>}
          </div>
          {cover && (
            <figure>
              {closed && <figcaption className="event-flyer-note"><strong>This event is over.</strong> The tickets and codes on this flyer no longer apply.</figcaption>}
              <Photo className="event-flyer" url={cover} alt={`Flyer for ${name}`} eager sizes="(min-width: 900px) 34rem, 92vw" />
            </figure>
          )}
        </div>
      </Band>
      {showRecap && (event.recapNotes || event.recapHighlights) && (
        <Band tone="paint" title="How it went">
          <div className="recap">
            {event.recapNotes && <div><Prose>{event.recapNotes}</Prose></div>}
            {event.recapHighlights && <div><Prose>{event.recapHighlights}</Prose></div>}
          </div>
        </Band>
      )}
      {photos.length > 0 && <Band tone="wall" title="More pictures"><PhotoWall photos={photos} label="picture" whole /></Band>}
    </PayLinks>
  )
}

function EventWhen({ event }: { event: PublicCampaignEvent }) {
  const start = event.startsAt || event.hafapass?.startsAt
  const end = event.endsAt || event.hafapass?.endsAt
  if (start) {
    const day = formatGuamDate(start, { weekday: 'long' })
    if (!end || end === start) return <>{day}, {formatGuamTime(start)}</>
    const sameDay = formatGuamDate(end) === formatGuamDate(start)
    return <>{day}, {formatGuamTime(start)} to {sameDay ? '' : `${formatGuamDate(end, { weekday: 'long' })}, `}{formatGuamTime(end)}</>
  }
  if (!event.dateLabel) return <>Date to be announced</>
  if (planLapsed(event)) return <>No new date yet<small>Was planned for {plannedFor(event.dateLabel)}</small></>
  const stamp = fundraiserDateStamp(event)
  const when = plannedFor(event.dateLabel)
  return <>{when}{stamp.detail && <small>{/\bTB[AD]\b/i.test(stamp.detail) ? 'Date to be announced' : stamp.detail}</small>}</>
}
