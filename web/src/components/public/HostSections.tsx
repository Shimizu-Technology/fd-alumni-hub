import { Link } from 'react-router-dom'
import { classPhotos } from '../../lib/photos'
import { fundraiserDateStamp } from '../../lib/fundraisers'
import { fundraiserOver } from '../../lib/season'
import type { ClassCohort, HostCampaignMeter, PublicCampaignEvent } from '../../lib/types'
import { CourtEnd } from './Court'
import { CourtMeter } from './CourtMeter'
import { EventRows, hasOpenDates } from './EventRows'
import { Band, More } from './kit'
import { PayButton, usePayCheck, usePayLink } from './PayLinks'
import { offerStands, type Offer } from '../../lib/payRule'
import { Photo } from './Photo'

/** A picture of the host class. `other` asks for a second one, so two pages in a row don't open on the same shot. */
export function hostPhoto(hostClass?: ClassCohort | null, other = false) {
  if (!hostClass) return null
  // These frames are wide, so a tall portrait is the last choice.
  const photos = classPhotos(hostClass.key).filter((note) => (note.w || 0) >= 1200)
    .sort((a, b) => Number((a.h || 0) > (a.w || 0)) - Number((b.h || 0) > (b.w || 0)))
  const [first, second] = [...photos.filter((note) => note.kind === 'action'), ...photos.filter((note) => note.kind !== 'action')]
  return (other && second) || first || null
}

export function HostBand({ hostClass, title, events, to, recap = false, selling = true }: {
  /** False once the host year has closed, so no row says tickets are on sale. */
  selling?: boolean
  /** The tournament is over, so nobody "is hosting" any more. */
  recap?: boolean
  hostClass?: ClassCohort | null
  title: string
  events: PublicCampaignEvent[]
  to: string
}) {
  // Once the tournament is over, a plan that never got a date isn't coming up any more.
  const open = events.filter((event) => !fundraiserOver(event) && (!recap || fundraiserDateStamp(event).dateTime))
  const last = [...events].reverse().find((event) => event.status === 'completed')
  const photo = hostPhoto(hostClass)
  const shown = open.slice(0, 3)
  return (
    <Band tone="floor" className={photo ? 'host-band host-band--photo' : 'host-band'} behind={<CourtEnd className="host-court" />}>
      {photo && <Photo className="host-band-photo" url={photo.url} ratio="3 / 2" sizes="(min-width: 900px) 46vw, 100vw" credit={photo.credit}><ArcEdge /></Photo>}
      <div className="host-band-copy">
        <h2 className="fd-h2">{!hostClass ? title : recap ? `The ${hostClass.displayName} hosted.` : `The ${hostClass.displayName} is hosting.`}</h2>
        <p className="fd-lead">{recap ? 'See what they put on along the way.' : open.length ? 'Come out to a fundraiser and help them get there.' : 'New fundraiser dates will be listed here.'}</p>
        {shown.length > 0 && <EventRows events={shown} open={selling} />}
        {shown.length === 0 && last && <EventRows events={[last]} open={selling} />}
        {hasOpenDates(shown) && <p className="event-legend">Dashed dates aren’t final yet.</p>}
        <div className="fd-actions"><Link className="fd-btn" to={to}>{open.length > shown.length ? `See all ${open.length} coming up` : 'See the fundraisers'}</Link></div>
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

/**
 * The court and the total. `giving` goes through the rule in lib/payRule: without
 * a link the page shows the total, says giving isn't open, and points to the
 * fundraisers. It never asks for money or sponsors it can't take.
 */
export function MeterBand({ meter, giving, instructions, hostName, fundraisersTo, over = false }: {
  over?: boolean
  hostName?: string
  meter: HostCampaignMeter
  giving: Offer | null
  instructions?: string | null
  /** Where the open fundraisers are listed. Leave out when there are none. A `#` means they are already on this page, so no link repeats them. */
  fundraisersTo?: string | null
}) {
  const donate = usePayLink(giving) !== 'none'
  const { selling } = usePayCheck()
  // There is a giving link on file, but this copy is too old to trust, or nobody has said which tournament is on.
  const unchecked = !donate && offerStands(giving, selling === undefined ? giving?.season : selling)
  // Without a goal there is nothing to paint, so the court stays off the page.
  const goal = meter.enabled && meter.goalCents > 0 ? meter : null
  if (!goal && !donate) return null
  const about = goal && !goal.goalReached && !over ? `The court fills in as the ${hostName || 'host class'} gets closer to its host-year goal.` : null
  const closed = donate ? null : unchecked ? 'We couldn’t check if online giving is open. Try again in a minute.' : `Online giving isn’t open right now.${fundraisersTo && !over ? ' You can help by coming to a fundraiser.' : ''}`
  return (
    <Band tone="paint" className="meter-band" id="raised">
      <div className="meter-band-grid">
        <div>
          <h2 className="fd-h2">{!goal ? 'How to help' : goal.goalReached ? 'The floor is painted.' : over ? 'What they raised.' : donate ? 'Help paint the floor.' : 'The floor so far.'}</h2>
          {donate && instructions ? <p className="fd-lead">{instructions}</p> : (about || closed) && <p className="fd-lead">{[about, closed].filter(Boolean).join(' ')}</p>}
          {donate ? (
            <div className="fd-actions">
              <PayButton offer={giving}>Give online</PayButton>
              <More to="/sponsors">Sponsor the tournament</More>
            </div>
          ) : !over && fundraisersTo && !fundraisersTo.startsWith('#') && <div className="fd-actions"><More to={fundraisersTo}>See the fundraisers</More></div>}
        </div>
        {goal && <CourtMeter meter={goal} />}
      </div>
    </Band>
  )
}
