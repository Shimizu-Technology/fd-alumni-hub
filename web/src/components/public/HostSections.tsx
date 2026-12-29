import { Link } from 'react-router-dom'
import { classPhotos } from '../../lib/photos'
import { fundraiserOver } from '../../lib/season'
import { safeHttpsHref } from '../../lib/urls'
import type { ClassCohort, HostCampaignMeter, PublicCampaignEvent } from '../../lib/types'
import { CourtEnd } from './Court'
import { CourtMeter } from './CourtMeter'
import { EventRows, hasOpenDates } from './EventRows'
import { Band, More, Out } from './kit'
import { Photo } from './Photo'

/** A picture of the host class, when the photo notes have one. */
export function hostPhoto(hostClass?: ClassCohort | null) {
  if (!hostClass) return null
  const photos = classPhotos(hostClass.key).filter((note) => (note.w || 0) >= 1200)
  return photos.find((note) => note.kind === 'action') || photos[0] || null
}

export function HostBand({ hostClass, title, events, to, recap = false }: {
  /** The tournament is over, so nobody "is hosting" any more. */
  recap?: boolean
  hostClass?: ClassCohort | null
  title: string
  events: PublicCampaignEvent[]
  to: string
}) {
  const open = events.filter((event) => !fundraiserOver(event))
  const last = [...events].reverse().find((event) => event.status === 'completed')
  const photo = hostPhoto(hostClass)
  const shown = open.slice(0, 3)
  return (
    <Band tone="floor" className={photo ? 'host-band host-band--photo' : 'host-band'} behind={<CourtEnd className="host-court" />}>
      {photo && <Photo className="host-band-photo" url={photo.url} ratio="3 / 2" sizes="(min-width: 900px) 46vw, 100vw" credit={photo.credit}><ArcEdge /></Photo>}
      <div className="host-band-copy">
        <h2 className="fd-h2">{!hostClass ? title : recap ? `The ${hostClass.displayName} hosted.` : `The ${hostClass.displayName} is hosting.`}</h2>
        <p className="fd-lead">{open.length ? 'Come out to a fundraiser and help them get there.' : recap ? 'See what they put on along the way.' : 'New fundraiser dates will be listed here.'}</p>
        {shown.length > 0 && <EventRows events={shown} />}
        {shown.length === 0 && last && <EventRows events={[last]} />}
        {hasOpenDates(shown) && <p className="event-legend">Dashed dates aren’t final yet.</p>}
        <div className="fd-actions"><Link className="fd-btn" to={to}>{open.length > shown.length ? `See all ${open.length} fundraisers` : 'See the fundraisers'}</Link></div>
      </div>
    </Band>
  )
}

/** On a phone the photo ends at the three-point line. */
function ArcEdge() {
  return (
    <svg className="arc-edge" viewBox="0 0 440 74" aria-hidden="true" focusable="false">
      <path d="M-20 74V66Q220 -30 460 66V74Z" fill="#6f1430" />
      <path d="M-20 66Q220 -30 460 66" fill="none" stroke="#f5b81c" strokeWidth="7" />
    </svg>
  )
}

export function MeterBand({ meter, donationUrl, instructions, hostName, over = false }: { over?: boolean; hostName?: string; meter: HostCampaignMeter; donationUrl?: string | null; instructions?: string | null }) {
  const donate = safeHttpsHref(donationUrl)
  // Without a goal there is nothing to paint, so the court stays off the page.
  const goal = meter.enabled && meter.goalCents > 0 ? meter : null
  if (!goal && !donate && !instructions) return null
  return (
    <Band tone="paint" className="meter-band">
      <div className="meter-band-grid">
        <div>
          <h2 className="fd-h2">{!goal ? 'How to help' : goal.goalReached ? 'The floor is painted.' : over ? 'What they raised.' : 'Help paint the floor.'}</h2>
          {(instructions || (goal && !goal.goalReached && !over && hostName)) && <p className="fd-lead">{instructions || `The court fills in as the ${hostName} gets closer to its host-year goal.`}</p>}
          <div className="fd-actions">
            {donate && <Out className="fd-btn" href={donate}>Give online</Out>}
            <More to="/sponsors">Sponsor the tournament</More>
          </div>
        </div>
        {goal && <CourtMeter meter={goal} />}
      </div>
    </Band>
  )
}
