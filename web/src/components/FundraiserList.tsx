import { Link } from 'react-router-dom'
import { formatGuamTime } from '../lib/datetime'
import { safeHttpsHref } from '../lib/urls'
import type { PublicCampaignEvent } from '../lib/types'
import { FundraiserTicketAction, eventKindLabel, fundraiserStatus, isClosedFundraiser } from './CampaignEventCard'
import { IconArrowRight } from './Icons'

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

function DateStampBlock({ stamp }: { stamp: DateStamp }) {
  const long = stamp.main.length > 4
  const content = (
    <>
      <span className={`fund-stamp-main${long ? ' fund-stamp-main--word' : ''}`}>{stamp.main}</span>
      {stamp.sub && <span className="fund-stamp-sub">{stamp.sub}</span>}
    </>
  )
  return stamp.dateTime
    ? <time className="fund-stamp" dateTime={stamp.dateTime}>{content}</time>
    : <div className="fund-stamp">{content}</div>
}

export function FundraiserList({ events, variant = 'upcoming' }: { events: PublicCampaignEvent[]; variant?: 'upcoming' | 'past' }) {
  return (
    <ol className={`fund-list fund-list--${variant}`}>
      {events.map((event) => <FundraiserRow key={event.id} event={event} />)}
    </ol>
  )
}

export function fundraiserListImage(event: PublicCampaignEvent) {
  if (event.status !== 'completed') return null
  return safeHttpsHref(event.imageUrl) || safeHttpsHref(event.recapPhotos?.[0]?.url)
}

function FundraiserRow({ event }: { event: PublicCampaignEvent }) {
  const detailHref = `/fundraisers/${encodeURIComponent(event.id)}`
  const completed = event.status === 'completed'
  const closed = isClosedFundraiser(event)
  const stamp = fundraiserDateStamp(event)
  const venue = event.venue || event.hafapass?.venueName
  const status = fundraiserStatus(event)
  const imageHref = fundraiserListImage(event)
  const meta = [stamp.detail, venue].filter(Boolean).join(' · ')

  return (
    <li className={`fund-row${completed ? ' fund-row--completed' : ''}${imageHref ? ' fund-row--with-media' : ''}`}>
      <DateStampBlock stamp={stamp} />
      <div className="fund-body">
        <p className="fund-kind">
          <span>{eventKindLabel(event.kind)}</span>
          <span className={`fund-status fund-status--${status.tone}`}>{status.label}</span>
          {status.price && <span className="fund-price">{status.price}</span>}
        </p>
        <h3 className="fund-title"><Link to={detailHref}>{event.title}</Link></h3>
        {meta && <p className="fund-meta">{meta}</p>}
        {completed && event.raisedDisplay && <p className="fund-raised">{event.raisedDisplay}</p>}
        {event.description && <p className="fund-line">{event.description}</p>}
        {!closed && event.hafapass?.stale && <p className="muted-note">{event.hafapass.availabilityLabel}</p>}
        <div className="fund-actions">
          <Link className="fund-link" to={detailHref}>
            {completed ? 'View recap & photos' : 'Event details'} <IconArrowRight size={14} />
          </Link>
          <FundraiserTicketAction event={event} />
        </div>
      </div>
      {imageHref && (
        <Link to={detailHref} className="fund-media" tabIndex={-1} aria-hidden="true">
          <img src={imageHref} alt="" loading="lazy" decoding="async" />
        </Link>
      )}
    </li>
  )
}
