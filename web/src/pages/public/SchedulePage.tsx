import { GameBoxScoreButton } from '../../components/GameBoxScoreDrawer'
import { Link } from 'react-router-dom'
import { useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { representedClassesLabel } from '../../lib/classes'
import { formatGuamDateTime, formatGuamTime, guamDayLabel, isPastGuamGame } from '../../lib/datetime'
import { useAsync } from '../../lib/hooks'
import { DEFAULT_GAME_VENUE, gameResultLabel } from '../../lib/games'
import { externalHref, numericSearchParam } from '../../lib/urls'
import type { Game, TeamSummary } from '../../lib/types'
import { EmptyState, LoadingState, PageHeader, Panel, SectionUnavailable, StatusBadge } from '../../components/ui'
import { OffSeasonEmptyState } from '../../components/OffSeasonEmptyState'
import { IconArrowRight, IconExternal } from '../../components/Icons'
import { useSiteMode } from '../../contexts/SiteModeContext'

export function SchedulePage() {
  const { siteMode, siteModeResolved } = useSiteMode()
  const [year] = useState(() => numericSearchParam('year'))
  const [division, setDivision] = useState('')
  const [phase, setPhase] = useState('')
  const [teamId, setTeamId] = useState(() => new URLSearchParams(window.location.search).get('teamId') || '')
  const queryKey = JSON.stringify({ year, division, phase, teamId })
  const { data: rawData, loading, error, reload } = useAsync(async () => ({
    queryKey,
    payload: await api.publicSchedule({ year, division, phase, teamId }),
  }), [queryKey])

  const data = rawData?.queryKey === queryKey ? rawData.payload : null
  const filterOptions = rawData?.payload || null
  const grouped = useMemo(() => groupGamesByDay(data?.games || []), [data?.games])
  const isOffSeason = !(error && !data) && (
    (!year && siteModeResolved && siteMode.mode === 'fundraising' && !siteMode.schedulePublished && (data?.games.length ?? 0) === 0)
    || Boolean(data && !data.tournament && data.games.length === 0)
  )

  return (
    <div className="page-stack schedule-page">
      <PageHeader
        eyebrow={filterOptions?.tournament ? `${filterOptions.tournament.year} tournament` : 'Schedule'}
        title="Tournament schedule"
        description="Game times are shown for Guam. Ticket and stream buttons route to partner platforms when links are available."
        actions={
          isOffSeason ? (
            <Link className="btn secondary" to="/info">Rules and ticket info</Link>
          ) : (
            <>
              <Link className="btn secondary" to="/bracket">Playoff bracket <IconArrowRight /></Link>
              <Link className="btn secondary" to="/info">Rules and ticket info</Link>
            </>
          )
        }
      />

      {!isOffSeason && (
        <Panel className="watch-hero today-schedule-callout compact-callout">
          <div>
            <h2>Today at The Jungle</h2>
            <p>Game-day notes, roster details, live links, and fan predictions.</p>
          </div>
          <Link className="btn primary" to="/today">Open Today <IconArrowRight /></Link>
        </Panel>
      )}

      {!isOffSeason && filterOptions && (
        <Panel className="toolbar-panel schedule-filter-panel">
          <label><span>Team entry</span><select value={teamId} onChange={(event) => setTeamId(event.target.value)}><option value="">All team entries</option>{filterOptions.teams.map((team) => <option key={team.id} value={team.id}>{team.displayName}</option>)}</select></label>
          <label><span>Division</span><select value={division} onChange={(event) => setDivision(event.target.value)}><option value="">All divisions</option>{filterOptions.divisions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
          <label><span>Phase</span><select value={phase} onChange={(event) => setPhase(event.target.value)}><option value="">All phases</option>{filterOptions.phases.map((item) => <option key={item} value={item}>{labelPhase(item)}</option>)}</select></label>
          {(teamId || division || phase) && <button className="btn secondary" type="button" onClick={() => { setTeamId(''); setDivision(''); setPhase('') }}>Clear filters</button>}
        </Panel>
      )}

      {error && !data ? (
        <SectionUnavailable
          title="Schedule is temporarily unavailable"
          description="Could not reach the tournament schedule API. Try again or browse tournament history and rules."
          onRetry={reload}
          action={<Link className="btn secondary" to="/history">Browse history</Link>}
        />
      ) : isOffSeason ? (
        <OffSeasonEmptyState
          title="The tournament schedule hasn’t been published yet"
          description="Game dates, tip-off times, and division matchups will appear here as soon as organizers publish the season schedule."
        />
      ) : loading && !data ? (
        <LoadingState label="Loading tournament schedule" />
      ) : (
        <>
          {error && (
            <Panel className="notice-panel">
              <span>Could not refresh schedule — showing last loaded games.</span>{' '}
              <button type="button" className="btn secondary small" onClick={() => void reload()}>Retry</button>
            </Panel>
          )}

          {grouped.length > 1 && (
            <nav className="schedule-day-jump" aria-label="Schedule day shortcuts">
              {grouped.map(([day, games]) => <a key={day} href={`#${dayAnchorId(day)}`}><strong>{shortDayLabel(day)}</strong><span>{games.length}</span></a>)}
            </nav>
          )}

          {grouped.length === 0 ? (
            <EmptyState title="No games match this view" description="Try another team, division, or phase to see scheduled games." />
          ) : (
            grouped.map(([day, games]) => (
              <section className="day-section" key={day} id={dayAnchorId(day)}>
                <h2>{day}</h2>
                <div className="game-card-grid">
                  {games.map((game) => <GameCard key={game.id} game={game} />)}
                </div>
              </section>
            ))
          )}
        </>
      )}
    </div>
  )
}

function GameCard({ game }: { game: Game }) {
  const scoreReady = game.homeScore !== null && game.awayScore !== null
  const resultPending = game.status === 'scheduled' && isPastGuamGame(game.startTime)

  return (
    <article className="game-card">
      <div className="game-card-top">
        <span className="game-time-mobile">{formatGuamTime(game.startTime)}</span><span className="game-time-full">{formatGuamDateTime(game.startTime)}</span>
        <StatusBadge status={resultPending ? 'result-pending' : game.status} />
      </div>
      <div className="matchup">
        <TeamLine team={game.awayTeam} fallback="Away team" score={game.awayScore} showScore={scoreReady} />
        <TeamLine team={game.homeTeam} fallback="Home team" score={game.homeScore} showScore={scoreReady} />
      </div>
      {game.status === 'final' && game.officialWinnerTeamId && <p>{gameResultLabel(game)}</p>}
      {game.status === 'final' && game.resultOutcome === 'overtime' && <p>Overtime</p>}
      {game.statusNote && <p className="game-status-note">{game.statusNote}</p>}
      <div className="game-meta">
        <span>{game.venue || DEFAULT_GAME_VENUE}</span>
        {(game.division || game.homeTeam?.division) && <span>{game.division || game.homeTeam?.division}</span>}
        {game.bracketCode && <span>{game.bracketCode}</span>}
      </div>
      <div className="game-actions">
        <GameBoxScoreButton game={game} />
        {game.ticketUrl ? <a className="btn secondary small" href={externalHref(game.ticketUrl) || undefined} target="_blank" rel="noreferrer">Tickets <IconExternal /></a> : <span className="link-muted">Ticket link pending</span>}
        {game.streamUrl ? <a className="btn secondary small" href={externalHref(game.streamUrl) || undefined} target="_blank" rel="noreferrer">Stream <IconExternal /></a> : <span className="link-muted">Stream link pending</span>}
      </div>
    </article>
  )
}

function TeamLine({ team, fallback, score, showScore }: { team?: TeamSummary | null; fallback: string; score: number | null; showScore: boolean }) {
  return (
    <div className="team-line">
      <div className="team-line-main">
        {team ? <Link to={`/teams/${team.id}`}>{team.displayName}</Link> : <strong>{fallback}</strong>}
        {team && <small>{representedClassesLabel(team)}</small>}
      </div>
      <span>{showScore ? score : '—'}</span>
    </div>
  )
}

function groupGamesByDay(games: Game[]) {
  const groups = new Map<string, Game[]>()
  games.forEach((game) => {
    const key = guamDayLabel(game.startTime)
    groups.set(key, [...(groups.get(key) || []), game])
  })
  return Array.from(groups.entries())
}

function dayAnchorId(day: string) {
  return `schedule-${day.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
}

function shortDayLabel(day: string) {
  return day.replace(/^[^,]+,\s*/, '')
}

function labelPhase(phase: string) {
  if (phase === 'fatherson') return 'Father-Son'
  return phase.charAt(0).toUpperCase() + phase.slice(1)
}
