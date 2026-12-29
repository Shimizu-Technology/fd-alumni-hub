import { Link, useParams } from 'react-router-dom'
import { GameRow, RosterList } from '../../components/public/Games'
import { Band, Empty, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { ChampionsBoard } from '../../components/public/ChampionsBoard'
import { StoryList } from '../../components/public/Stories'
import { pressStories } from '../../lib/articles'
import { api } from '../../lib/api'
import { sortedClassCohorts } from '../../lib/classes'
import { gameView, hasResult, teamName } from '../../lib/gameView'
import { classRouteKey } from '../../lib/history'
import { useAsync } from '../../lib/hooks'

export function TeamProfilePage() {
  const { teamId = '' } = useParams()
  const { data: raw, loading, error, errorStatus, reload } = useAsync(async () => {
    if (!teamId) throw new Error('Team entry profile not found')
    return { teamId, payload: await api.publicTeam(teamId) }
  }, [teamId])
  const data = raw?.teamId === teamId ? raw.payload : null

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
  // Records come from the standings only, so a half-filled archive never invents one.
  const record = standing && standing.wins + standing.losses > 0 ? `${count(standing.wins, 'win', 'wins')}, ${count(standing.losses, 'loss', 'losses')} in pool play` : null

  return (
    <>
      <PageTop
        title={/^\d/.test(name) ? `Team ${name}` : name}
        back={{ to: `/history/${tournament.year}`, label: `${tournament.year} tournament` }}
        lead={[team.division && `${team.division} division`, record].filter(Boolean).join('. ') || undefined}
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
    </>
  )
}

function count(value: number, one: string, many: string) {
  return `${value} ${value === 1 ? one : many}`
}
