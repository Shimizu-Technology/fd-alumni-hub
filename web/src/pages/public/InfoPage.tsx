import { Link, useSearchParams } from 'react-router-dom'
import { Band, More, Out, PageTop, StaleNote } from '../../components/public/kit'
import { Photo } from '../../components/public/Photo'
import { payCheck, PayLinks, TicketLink, usePayRefresh } from '../../components/public/PayLinks'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { pagePhoto } from '../../lib/photos'
import type { InfoGuide } from '../../lib/types'
import { tournamentPhase } from '../../lib/season'
import { hafapassUrl } from '../../lib/site'
import { safeHttpsHref } from '../../lib/urls'

const fallback: InfoGuide = {
  venueName: 'The Jungle (FD Gym)',
  venueAddress: '',
  ticketSourceName: 'HåfaPass',
  ticketSourceUrl: '/tickets',
  ticketSummary: 'Visit tournament tickets for current HåfaPass listings and session pricing.',
  doorInfo: 'Check the ticket listing for entry details for your session.',
  eligibilityHighlights: ['Confirm player eligibility and waiver requirements with tournament staff.'],
  gameRuleHighlights: ['Check the current tournament bylaws for game format and tie-break rules.'],
  conductHighlights: ['Treat officials, staff, alumni, families, and fans with respect.'],
  bylawDisclaimer: 'Follow the full tournament bylaws and current instructions from tournament staff.',
}

const gym = pagePhoto('info')

export function InfoPage() {
  const { siteMode, siteModeResolved } = useSiteMode()
  const [search] = useSearchParams()
  const year = search.get('year') || undefined
  const tournamentId = search.get('tournamentId') || undefined
  const page = useAsync(async () => ({
    key: JSON.stringify([year, tournamentId]),
    payload: await api.publicInfo({ year, tournamentId }),
  }), [year, tournamentId])
  const { data, error, reload } = page
  const season = data?.key === JSON.stringify([year, tournamentId]) ? data.payload : null
  const guide = season?.infoGuide || fallback
  const ticketPath = /^\/(?!\/)[^\\\s]*$/.test(guide.ticketSourceUrl) ? guide.ticketSourceUrl : null
  // An address typed in by organizers. Until the server confirms it, our own tickets page is the way in.
  const typedIn = ticketPath ? null : safeHttpsHref(guide.ticketSourceUrl)
  const scheduleOpen = siteMode.sections.schedule && !(siteMode.mode === 'fundraising' && !siteMode.schedulePublished)
  // The menu setting doesn't say what is on sale, so before the season this points at the page that knows.
  const ticketsOpen = siteMode.sections.tickets
  usePayRefresh(page, Boolean(ticketsOpen && typedIn && season?.tournament.status !== 'completed' && tournamentPhase(season?.tournament) !== 'after'))
  const rules = [
    { title: 'Who can play', items: guide.eligibilityHighlights },
    { title: 'How games work', items: guide.gameRuleHighlights },
    { title: 'In the gym', items: guide.conductHighlights },
  ].filter(({ items }) => items.length)

  const ourTickets = <Link className="fd-link" to={(ticketsOpen && ticketPath) || '/tickets'}>Tournament tickets</Link>

  return (
    <PayLinks check={payCheck(page, season)}>
      <PageTop title="Before you come" lead={season ? `Venue, tickets and rules for ${season.tournament.year}.` : 'Venue, tickets and rules.'} />
      {error && <StaleNote onRetry={reload}>{season ? 'This page couldn’t refresh. You’re seeing the last copy.' : 'This year’s details didn’t load. Here is the general guide.'}</StaleNote>}
      <Band tone="wall">
        <div className="info-grid">
          <dl className="fact-list fact-list--big">
            <div><dt>Where</dt><dd>{guide.venueName}{guide.venueAddress && <small>{guide.venueAddress}</small>}</dd></div>
            {ticketsOpen && <div><dt>At the door</dt><dd>{guide.doorInfo}</dd></div>}
            <div><dt>Tickets</dt><dd>{ticketsOpen ? guide.ticketSummary : !siteModeResolved ? `Ticket details didn’t load. Check ${guide.ticketSourceName} for the latest.` : siteMode.mode === 'tournament_recap' ? 'This tournament is over.' : `Passes and nightly tickets are sold on ${guide.ticketSourceName}. Our tickets page shows what’s listed now.`}
              <span className="fd-actions">
                {!siteModeResolved && <Out href={hafapassUrl}>HåfaPass</Out>}
                {ticketsOpen && typedIn ? <TicketLink href={typedIn} instead={ourTickets}>{guide.ticketSourceName}</TicketLink> : ourTickets}
                {scheduleOpen && <More to="/schedule">Schedule</More>}
              </span>
            </dd></div>
          </dl>
          {gym && <Photo url={gym.url} ratio="4 / 3" sizes="(min-width: 900px) 40vw, 92vw" credit={gym.credit} />}
        </div>
      </Band>
      <Band tone="paint" title="Rules in short" lead={<>{guide.bylawDisclaimer}{season && tournamentPhase(season.tournament) === 'before' && ` Rules can change before the ${season.tournament.year} games start.`}</>}>
        <div className="rule-groups">
          {rules.map(({ title, items }) => (
            <section key={title}><h3 className="fd-h3">{title}</h3><ul className="fd-bullets">{items.map((item, index) => <li key={index}>{item}</li>)}</ul></section>
          ))}
        </div>
      </Band>
    </PayLinks>
  )
}
