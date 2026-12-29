import { Link } from 'react-router-dom'
import { GameBoxScoreButton } from '../../../components/GameBoxScoreDrawer'
import { IconExternal } from '../../../components/Icons'
import { PhotoGallery } from '../../../components/PhotoGallery'
import { PredictionPollCard } from '../../../components/PredictionPollCard'
import { EmptyState, Panel, StatusBadge } from '../../../components/ui'
import { formatGuamDate, formatGuamDateTime } from '../../../lib/datetime'
import { DEFAULT_GAME_VENUE, gameResultLabel, hasScore as bothScores } from '../../../lib/games'
import { sellsTickets } from '../../../lib/gameView'
import type { Game, PredictionPoll, RosterEntry, TonightPayload } from '../../../lib/types'
import { safeHttpsHref, safePublicImageHref } from '../../../lib/urls'

/** The night editor's preview. Public visitors see TonightGuide in pages/public/TodayPage. */
export function TonightPreview({ data, onJump, onVote, voteError }: {
  data: TonightPayload
  onJump?: (date: string) => void
  onVote?: (poll: PredictionPoll, teamId: string) => Promise<void>
  voteError?: string
}) {
  const note = data.gameDayNote
  const spotlight = note?.hostSpotlight
  const safePhoto = safePublicImageHref(spotlight?.photoUrl)
  const photos = (note?.photos || []).flatMap((photo) => {
    const url = safePublicImageHref(photo.url)
    return url ? [{ ...photo, url }] : []
  })
  const events = note?.specialEvents || []
  const linked = (data.linkedCampaignEvents || []).filter((event) => !events.some((custom) => custom.campaignEventId === event.id))
  const hostClass = spotlight?.hostClassLabel?.trim() || note?.hostClass?.trim()
  const hasSpotlight = Boolean(hostClass || spotlight?.headline?.trim() || spotlight?.body?.trim() || safePhoto)
  const menu = note?.menuItems || []
  const updates = data.updates || []
  const sponsors = data.sponsors || []
  const hasMenu = Boolean(menu.length || note?.foodMenu?.trim())
  const hasUpdates = Boolean(updates.length || note?.announcement?.trim())
  const hasSponsors = Boolean(sponsors.length || note?.sponsorShoutout?.trim())
  const hasCompanion = hasSpotlight || hasMenu || photos.length > 0 || events.length > 0 || linked.length > 0 || hasUpdates || hasSponsors
  const noNightProgram = !data.games.length && !hasCompanion
  const hasPrimary = Boolean(data.games.length || data.predictionPolls.length || noNightProgram)

  return (
    <>
      {data.alerts?.map((alert) => (
        <div key={alert.id} className={`tournament-alert-banner tournament-alert-banner--${alert.severity}`} role={alert.severity === 'urgent' ? 'alert' : 'status'}>
          <span className="tournament-alert-pill">{alert.severity}</span>
          <div className="tournament-alert-copy"><strong>{alert.title}</strong><p>{alert.message}</p></div>
        </div>
      ))}
      <div className={hasPrimary && hasCompanion ? 'tonight-guide tonight-guide--split' : 'tonight-guide'}>
        {hasPrimary && <div className="tonight-column">
          {data.games.length > 0 && <Panel className="tonight-scores">
            <h2>Tip-offs &amp; Live Scores</h2>
            <div className="today-game-list">
              {data.games.map((game) => <TodayGameCard key={game.id} game={game} fallbackTicketUrl={data.fallbackTicketUrl || null} />)}
            </div>
          </Panel>}
          {noNightProgram && <EmptyState
            title={data.isRestDay ? 'Rest day at The Jungle' : 'No published games for this night'}
            description={data.isRestDay ? 'There are no games or events on this date.' : undefined}
            action={data.nextScheduledDate && onJump ? (
              <button type="button" className="btn primary" onClick={() => onJump(data.nextScheduledDate!)}>
                Next scheduled night · {formatGuamDate(data.nextScheduledDate, { weekday: 'short', year: undefined })}
              </button>
            ) : undefined}
          />}
          {data.predictionPolls.length > 0 && <Panel>
            <h2>Fan Predictions</h2>
            {voteError && <p className="form-error" role="alert">{voteError}</p>}
            <div className="prediction-grid">{data.predictionPolls.map((poll) => <PredictionPollCard key={poll.id} poll={poll} onVote={onVote} />)}</div>
          </Panel>}
        </div>}

        {hasCompanion && <div className="tonight-column">
          {hasSpotlight && <Panel>
            <h2>Host Class Spotlight</h2>
            {safePhoto && <img className="night-spotlight-photo" src={safePhoto} alt="" loading="lazy" />}
            {hostClass && <p className="tonight-host-class">{hostClass}</p>}
            {spotlight?.headline && <h3>{spotlight.headline}</h3>}
            {spotlight?.body && <p className="night-copy">{spotlight.body}</p>}
          </Panel>}

          {hasMenu && <Panel>
            <h2>Food &amp; Drink Menu</h2>
            {menu.length ? <ul className="today-menu">
              {menu.map((item, index) => <li key={index}>
                <div><strong>{item.name}</strong> {item.price && <span>{item.price}</span>}
                  {item.category && <small>{item.category}</small>}
                  {item.notes && <p>{item.notes}</p>}
                </div>
                <span className={`tournament-alert-pill tournament-alert-pill--${item.available === false ? 'warning' : 'info'}`}>{item.available === false ? 'Sold out' : 'Available'}</span>
              </li>)}
            </ul> : <p className="night-copy">{note?.foodMenu}</p>}
          </Panel>}

          {photos.length > 0 && <Panel>
            <PhotoGallery key={data.date} photos={photos} title="Tonight’s Photos & Flyers" photoLabel="photo or flyer" headingLevel={2} />
          </Panel>}

          {events.length > 0 && <Panel>
            <h2>Special Events &amp; Theme Nights</h2>
            <div className="tonight-entry-list">
              {events.map((event, index) => <article key={index}>
                <h3>{event.campaignEventId ? <Link to={`/fundraisers/${encodeURIComponent(event.campaignEventId)}`}>{event.title}</Link> : event.title}</h3>
                {event.timeLabel && <p className="muted">{event.timeLabel}</p>}
                {event.description && <p className="night-copy">{event.description}</p>}
              </article>)}
            </div>
          </Panel>}

          {hasUpdates && <Panel>
            <h2>Organizer Updates</h2>
            <div className="tonight-entry-list">
              {note?.announcement && <p className="night-copy">{note.announcement}</p>}
              {updates.map((update) => <article key={update.id}>
                <h3>{update.title}</h3>
                <p className="night-copy">{update.body}</p>
              </article>)}
            </div>
          </Panel>}

          {linked.length > 0 && <Panel>
            <h2>Linked Fundraisers</h2>
            <div className="tonight-entry-list">
              {linked.map((event) => <article key={event.id}>
                <h3><Link to={`/fundraisers/${encodeURIComponent(event.id)}`}>{event.title}</Link></h3>
                {(event.startsAt || event.dateLabel) && <p className="muted">{event.startsAt ? formatGuamDateTime(event.startsAt) : event.dateLabel}</p>}
                {event.description && <p className="night-copy">{event.description}</p>}
              </article>)}
            </div>
          </Panel>}

          {hasSponsors && <Panel>
            <h2>Sponsors</h2>
            {note?.sponsorShoutout && <p className="night-copy">{note.sponsorShoutout}</p>}
            {sponsors.length > 0 && <ul className="tonight-sponsors">
              {sponsors.map((sponsor) => {
                const href = safeHttpsHref(sponsor.targetUrl)
                return <li key={sponsor.id}>{href ? <a href={href}>{sponsor.name}</a> : sponsor.name}</li>
              })}
            </ul>}
          </Panel>}
        </div>}
      </div>
    </>
  )
}

function TodayGameCard({
  game,
  fallbackTicketUrl,
}: {
  game: Game
  fallbackTicketUrl: string | null
}) {
  const hasScore = bothScores(game)
  const isFinal = game.status === 'final'
  const awayWon = isFinal && (game.officialWinnerTeamId
    ? game.officialWinnerTeamId === game.awayTeamId
    : hasScore && (game.awayScore ?? 0) > (game.homeScore ?? 0))
  const homeWon = isFinal && (game.officialWinnerTeamId
    ? game.officialWinnerTeamId === game.homeTeamId
    : hasScore && (game.homeScore ?? 0) > (game.awayScore ?? 0))
  const directTicketHref = safeHttpsHref(game.ticketUrl)
  const effectiveTicketHref = sellsTickets(game) ? directTicketHref || safeHttpsHref(fallbackTicketUrl) : null
  const streamHref = safeHttpsHref(game.streamUrl)
  const hasBoxScore = isFinal && Boolean(game.hasPublishedBoxScore)
  const hasActions = Boolean(hasBoxScore || effectiveTicketHref || streamHref)

  return (
    <article className="today-game-card today-game-card--no-poll">
      <div className="today-game-main">
        <div className="game-card-top">
          <span>{formatGuamDateTime(game.startTime)}</span>
          <StatusBadge status={game.status} />
        </div>
        <h3 className="sr-only">
          {game.awayTeam?.displayName || 'Away team'} at {game.homeTeam?.displayName || 'Home team'}
        </h3>
        <div className="today-scoreboard" role="group" aria-label="Game matchup">
          <div className={`today-scoreboard-row${awayWon ? ' today-scoreboard-row--winner' : ''}`}>
            <span className="today-scoreboard-team">
              <TeamNameLink team={game.awayTeam} fallback="Away team" />
              {awayWon && <span className="sr-only"> (Winner)</span>}
            </span>
            {hasScore && <strong className="today-scoreboard-score">{game.awayScore}</strong>}
          </div>
          <div className={`today-scoreboard-row${homeWon ? ' today-scoreboard-row--winner' : ''}`}>
            <span className="today-scoreboard-team">
              <TeamNameLink team={game.homeTeam} fallback="Home team" />
              {homeWon && <span className="sr-only"> (Winner)</span>}
            </span>
            {hasScore && <strong className="today-scoreboard-score">{game.homeScore}</strong>}
          </div>
        </div>
        {isFinal && game.officialWinnerTeamId && <p>{gameResultLabel(game)}</p>}
        {isFinal && game.resultOutcome === 'overtime' && <p>Overtime</p>}
        {game.statusNote && <p className="game-status-note">{game.statusNote}</p>}
        <p>{game.venue || DEFAULT_GAME_VENUE}</p>
        {hasActions && (
          <div className="game-actions">
            <GameBoxScoreButton game={game} />
            {effectiveTicketHref && (
              <a className="btn secondary small" href={effectiveTicketHref} target="_blank" rel="noreferrer">
                {directTicketHref ? 'Tickets' : 'Tournament tickets'} <IconExternal />
              </a>
            )}
            {streamHref && (
              <a className="btn primary small" href={streamHref} target="_blank" rel="noreferrer">Stream <IconExternal /></a>
            )}
          </div>
        )}
        <RosterDetails game={game} />
      </div>
    </article>
  )
}

function RosterDetails({ game }: { game: Game }) {
  const awayRoster = activeRoster(game.awayTeam?.rosterEntries)
  const homeRoster = activeRoster(game.homeTeam?.rosterEntries)
  if (!awayRoster.length && !homeRoster.length) return null

  return (
    <details className="roster-details">
      <summary>Rosters</summary>
      <div className="roster-columns">
        <RosterList teamId={game.awayTeam?.id} title={game.awayTeam?.displayName || 'Away team'} entries={awayRoster} />
        <RosterList teamId={game.homeTeam?.id} title={game.homeTeam?.displayName || 'Home team'} entries={homeRoster} />
      </div>
    </details>
  )
}

function TeamNameLink({ team, fallback }: { team?: Game['awayTeam'] | null; fallback: string }) {
  return team ? <Link to={`/teams/${team.id}`}>{team.displayName}</Link> : <>{fallback}</>
}

function RosterList({ teamId, title, entries }: { teamId?: string; title: string; entries: RosterEntry[] }) {
  return <div><h3>{teamId ? <Link to={`/teams/${teamId}`}>{title}</Link> : title}</h3>{entries.length ? <ul>{entries.map((entry) => <li key={entry.id}>{entry.jerseyNumber && <span>#{entry.jerseyNumber}</span>}<strong>{entry.name}</strong>{entry.nickname && <small>“{entry.nickname}”</small>}{entry.position && <small>{entry.position}</small>}</li>)}</ul> : <p className="muted">Roster pending</p>}</div>
}

function activeRoster(entries?: RosterEntry[]) {
  return (entries || []).filter((entry) => entry.active)
}
