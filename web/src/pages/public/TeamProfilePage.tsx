import { Link, useParams } from 'react-router-dom'
import { GameRow, RosterList } from '../../components/public/Games'
import { Band, Empty, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { ChampionsBoard } from '../../components/public/ChampionsBoard'
import { StoryList } from '../../components/public/Stories'
import { pressStories } from '../../lib/articles'
import { payCheck, PayLinks, usePayRefresh } from '../../components/public/PayLinks'
import { api } from '../../lib/api'
import { sortedClassCohorts } from '../../lib/classes'
import { gameView, hasResult, offersTickets, teamName } from '../../lib/gameView'
import { classRouteKey } from '../../lib/history'
import { useAsync } from '../../lib/hooks'
import type { Game } from '../../lib/types'

export function TeamProfilePage() {
  const { teamId = '' } = useParams()
  const page = useAsync(async () => {
    if (!teamId) throw new Error('Team entry profile not found')
    return { teamId, payload: await api.publicTeam(teamId) }
  }, [teamId])
  const { data: raw, loading, error, errorStatus, reload } = page
  const data = raw?.teamId === teamId ? raw.payload : null
  usePayRefresh(page, offersTickets(data?.games || [], data?.tournament))

  if (!data) {
    return (
      <>
        <PageTop title={errorStatus === 404 ? 'Team not found' : 'Team'} back={{ to: '/teams', label: 'All teams' }} />
        {loading ? <Loading label="Loading team" /> : (
          <Band tone="wall">
            {errorStatus === 404
              ? <Empty title="No team here" action={<Link className="fd-btn" to="/history">Past tournaments</Link>}>The link may be old. Try the schedule or a past tournament.</Empty>
              : <Trouble title="This team didn’t load" onRetry={reload} action={<More to="/history">Past tournaments</More>} />}
          </Band>
        )}
      </>
    )
  }

  const { team, tournament, standing, games, articles, titleRecords } = data
  const name = teamName(team)
  const stories = pressStories(articles)
  const cohorts = sortedClassCohorts(team.classCohorts || [])
  const roster = (team.rosterEntries || []).filter((entry) => entry.active)
  const byTime = [...games].sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))
  const live = byTime.filter((game) => gameView(game).tone === 'live')
  const ahead = byTime.filter((game) => ['next', 'off'].includes(gameView(game).tone))
  const played = byTime.filter((game) => !ahead.includes(game) && !live.includes(game)).reverse()
  const scored = played.filter(hasResult)
  const unscored = played.filter((game) => !hasResult(game))
  const record = poolRecord(team.id, games, standing)

  return (
    <PayLinks check={payCheck(page, data)}>
      <PageTop
        title={/^\d/.test(name) ? `Team ${name}` : name}
        back={{ to: `/history/${tournament.year}`, label: `${tournament.year} tournament` }}
        lead={[teamDivision(team.division, games), record].filter(Boolean).join('. ') || undefined}
      >
        {cohorts.length > 0 && (
          <p className="class-links">{cohorts.map((cohort) => <Link key={cohort.key} className="fd-link" to={`/classes/${classRouteKey(cohort.key)}`}>{cohort.displayName}</Link>)}</p>
        )}
      </PageTop>
      {error && <StaleNote onRetry={reload}>This page couldn’t refresh. You’re seeing the last copy.</StaleNote>}
      {live.length > 0 && <Band tone="night" title="Playing now">{live.map((game) => <GameRow key={game.id} game={game} big />)}</Band>}
      {ahead.length > 0 && <Band tone="wall" title="Coming up"><div className="game-list game-list--grid">{ahead.map((game) => <GameRow key={game.id} game={game} showDate />)}</div></Band>}
      {(played.length > 0 || !games.length) && (
        <Band tone="wall" title={`${tournament.year} games`}>
          {!games.length && <p className="fd-lead">No games on record for this team.</p>}
          {scored.length > 0 && <div className="game-list game-list--grid">{scored.map((game) => <GameRow key={game.id} game={game} showDate />)}</div>}
          {unscored.length > 0 && (scored.length ? (
            <details className="fd-details"><summary>{unscored.length} more without a score</summary><div className="game-list game-list--grid">{unscored.map((game) => <GameRow key={game.id} game={game} showDate />)}</div></details>
          ) : <div className="game-list game-list--grid">{unscored.map((game) => <GameRow key={game.id} game={game} showDate />)}</div>)}
        </Band>
      )}
      <Band tone="paint" title="Roster">
        {roster.length ? <RosterList entries={roster} /> : <p className="fd-lead">No roster has been posted.</p>}
      </Band>
      {titleRecords.length > 0 && (
        <Band tone="night" title={cohorts.length > 1 ? 'Titles won by these classes' : 'Titles won by this class'}><ChampionsBoard records={titleRecords} /></Band>
      )}
      {stories.length > 0 && <Band tone="wall" title="Stories"><StoryList articles={stories} step={5} /></Band>}
    </PayLinks>
  )
}

/** The server does the counting. The record only shows when it agrees with the games listed below it. */
function poolRecord(teamId: string, games: Game[], standing?: { wins: number; losses: number } | null) {
  if (!standing || standing.wins + standing.losses === 0) return null
  const pool = games.filter((game) => game.phase === 'pool').map((game) => ({ game, view: gameView(game) }))
  if (pool.some(({ view }) => view.tone === 'quiet')) return null
  const decided = pool.filter(({ view }) => view.winner)
  const wins = decided.filter(({ game, view }) => (view.winner === 'home' ? game.homeTeamId : game.awayTeamId) === teamId).length
  if (wins !== standing.wins || decided.length - wins !== standing.losses) return null
  return `${count(wins, 'win', 'wins')}, ${count(standing.losses, 'loss', 'losses')} in pool play`
}

/** In 2025 the oldest teams played Gold pool games, then had Platinum playoffs of their own. */
function teamDivision(division: string | null | undefined, games: Game[]) {
  if (!division) return null
  const pool = new Set(games.filter((game) => game.phase === 'pool' && game.division).map((game) => game.division))
  const [other] = pool
  return pool.size === 1 && other !== division ? `${other} pool play, ${division} playoffs` : `${division} division`
}

function count(value: number, one: string, many: string) {
  return `${value} ${value === 1 ? one : many}`
}
