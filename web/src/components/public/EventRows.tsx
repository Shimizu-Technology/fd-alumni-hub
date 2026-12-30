import { Link } from 'react-router-dom'
import type { PublicCampaignEvent } from '../../lib/types'
import { eventKindLabel, eventTitle, fundraiserDateStamp, fundraiserStatus, plannedFor } from '../../lib/fundraisers'
import { planLapsed } from '../../lib/season'
import { IconArrowRight } from '../Icons'
import { eventCanChange } from '../../lib/openNow'
import { useKeepChecking, usePayCheck } from './PayLinks'

/** One line per fundraiser: when, what, and only the status that matters. `open` is false when nothing here may read as on sale. `watch` keeps the page reading all the same. */
export function EventRows({ events, open = true, watch = open }: { events: PublicCampaignEvent[]; open?: boolean; watch?: boolean }) {
  const { freshness } = usePayCheck()
  useKeepChecking(watch && events.some(eventCanChange))
  return (
    <ol className="event-rows">
      {events.map((event) => {
        const lapsed = planLapsed(event)
        const stamp = lapsed ? { main: 'TBA', sub: null, dateTime: null } : fundraiserDateStamp(event)
        const status = fundraiserStatus(event, open && freshness === 'fresh')
        const set = Boolean(stamp.dateTime)
        const venue = event.venue || event.hafapass?.venueName
        const note = event.status === 'completed' && event.raisedDisplay
          ? event.raisedDisplay
          : lapsed ? `Was planned for ${plannedFor(event.dateLabel)}. No new date yet.`
          : status.label !== 'Upcoming' ? [status.label, status.price].filter(Boolean).join(' · ') : null
        const { name, partner } = eventTitle(event.title)
        const place = partner ? null : venue && !/\bTBA\b/i.test(venue) ? venue : null
        return (
          <li key={event.id}>
            <Link to={`/fundraisers/${encodeURIComponent(event.id)}`} className="event-row">
              <span className={`event-stamp${set ? ' event-stamp--set' : ''}`}>
                <strong className={stamp.main.length > 4 ? 'is-word' : undefined}>{stamp.main}</strong>
                {stamp.sub && <span>{stamp.sub}</span>}
                {!set && event.status !== 'completed' && <span className="sr-only">, date not final</span>}
              </span>
              <span className="event-copy">
                <strong>{name}</strong>
                <span>{[partner || eventKindLabel(event.kind), place].filter(Boolean).join(' · ')}</span>
                {note && <em className={`event-note event-note--${status.tone}`}>{note}</em>}
              </span>
              <IconArrowRight size={18} />
            </Link>
          </li>
        )
      })}
    </ol>
  )
}

export function hasOpenDates(events: PublicCampaignEvent[]) {
  return events.some((event) => !fundraiserDateStamp(event).dateTime)
}
