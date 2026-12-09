import { Link, useParams } from 'react-router-dom'
import { api } from '../../lib/api'
import { representedClassesSentence, sortedClassCohorts } from '../../lib/classes'
import { formatGuamDateTime } from '../../lib/datetime'
import { DEFAULT_GAME_VENUE, gameResultLabel } from '../../lib/games'
import { classRouteKey } from '../../lib/history'
import { useAsync } from '../../lib/hooks'
import type { Article, ClassCohort, Game, RosterEntry, Team } from '../../lib/types'
import { EmptyState, LoadingState, PageHeader, Panel, SectionUnavailable, StatCard, StatusBadge } from '../../components/ui'
import { IconArrowRight, IconExternal } from '../../components/Icons'

export function TeamProfilePage() {
  const { teamId = '' } = useParams()
  const { data, loading, error, errorStatus, reload } = useAsync(async () => {
    if (!teamId) throw new Error('Team entry profile not found')
    return api.publicTeam(teamId)
  }, [teamId])

  if (loading && !data) return <LoadingState label="Loading team entry profile" />
  if (error) {
    if (errorStatus === 404) {
      return (
        <div className="page-stack team-profile-page">
          <PageHeader
            eyebrow="Team entry"
            title="Team entry not found"
            description="No team profile matches this link."
            actions={<Link className="btn secondary" to="/history">Back to history <IconArrowRight /></Link>}
          />
          <EmptyState
            title="Team entry not found"
            description="Check the schedule or champion history to find a valid team profile."
            action={<Link className="btn secondary" to="/schedule">View schedule</Link>}
          />
        </div>
      )
    }

    return (
      <div className="page-stack team-profile-page">
        <PageHeader
          eyebrow="Team entry"
          title="Class team profile"
          description="Team rosters, games, and records require a live API connection."
          actions={<Link className="btn secondary" to="/history">Back to history <IconArrowRight /></Link>}
        />
        <SectionUnavailable
          title="Team profile is temporarily unavailable"
          description={error}
          onRetry={reload}
          action={<Link className="btn secondary" to="/history">Browse offline champions</Link>}
        />
      </div>
    )
  }
  if (!data) return <EmptyState title="Team entry profile unavailable" />

  const titles = data.titleRecords
  const roster = activeRoster(data.team.rosterEntries)
  const finalGames = data.games.filter((game) => game.status === 'final')
  const nextGame = nextUpcomingGame(data.games)
  const recordLabel = data.standing ? `${data.standing.wins}–${data.standing.losses}` : 'Pending'

  return (
    <div className="page-stack team-profile-page">
      <PageHeader
        eyebrow={`${data.tournament.year} team entry`}
        title={data.team.displayName}
        description={`${data.team.division || 'Division pending'} · ${data.tournament.name}. View this team entry roster, schedule, results, and represented class title credits.`}
        actions={<Link className="btn secondary" to={`/schedule?year=${data.tournament.year}&teamId=${data.team.id}`}>Schedule filter <IconArrowRight /></Link>}
      />

      <section className="team-profile-hero panel">
        <div>
          <span className="team-card-kicker">{data.team.classYearLabel}</span>
          <h2>{data.team.displayName}</h2>
          <p>{representedClassesSentence(data.team)}</p>
          <ClassChipLinks cohorts={data.team.classCohorts} />
          <p>{nextGame ? `Next game: ${teamGameLabel(nextGame)} · ${formatGuamDateTime(nextGame.startTime)}` : finalGames.length ? `${finalGames.length} completed ${finalGames.length === 1 ? 'game' : 'games'} recorded.` : 'Schedule details are still being loaded.'}</p>
        </div>
        <div className="team-profile-hero-actions">
          <StatusBadge status={data.tournament.status} />
          <Link className="btn primary" to={`/standings?year=${data.tournament.year}&teamId=${data.team.id}`}>Find in standings</Link>
        </div>
      </section>

      <div className="stats-grid four">
        <StatCard label="Record" value={recordLabel} tone="maroon" />
        <StatCard label="Games" value={data.games.length} detail={`${finalGames.length} final`} />
        <StatCard label="Class title credits" value={titles.length} detail={titles[0] ? `Latest ${titles[0].year}` : 'No verified titles yet'} tone="gold" />
        <StatCard label="Roster" value={roster.length} detail={roster.length ? (roster.length === 1 ? 'player listed' : 'players listed') : 'pending'} />
      </div>

      <div className="split-grid team-profile-split">
        <Panel>
          <div className="section-heading"><h2>Team entry schedule</h2><span>{data.games.length} {data.games.length === 1 ? 'game' : 'games'}</span></div>
          {!data.games.length ? <EmptyState title="No games found" description="This team entry does not have games in the selected tournament yet." /> : <TeamGameList games={data.games} team={data.team} />}
        </Panel>
        <Panel>
          <div className="section-heading"><h2>Roster</h2><span>{roster.length}</span></div>
          {!roster.length ? <EmptyState title="Roster pending" description="Roster details will appear when organizers provide player information." /> : <RosterList entries={roster} />}
        </Panel>
      </div>

      <div className="split-grid team-profile-split">
        <Panel>
          <div className="section-heading"><h2>Represented class credits</h2><span>{titles.length}</span></div>
          {!titles.length ? <EmptyState title="No verified titles in archive" description="Historical champion records are still being verified for this team entry's represented classes." /> : (
            <div className="title-history-list">
              {titles.map((record) => (
                <Link key={record.id} to={`/history/${record.year}`} className="title-history-row">
                  <strong>{record.year}</strong>
                  <span>{record.runnerUpLabel ? `Defeated ${record.runnerUpLabel}` : 'Champion record'}</span>
                  <small>{record.score ? `${record.score} · ` : ''}{record.source}</small>
                </Link>
              ))}
            </div>
          )}
        </Panel>
        <Panel>
          <div className="section-heading"><h2>Related coverage</h2><span>{data.articles.length}</span></div>
          {!data.articles.length ? <EmptyState title="Coverage pending" description="Game-linked articles for this team entry will appear here." /> : <CoverageList articles={data.articles} />}
        </Panel>
      </div>
    </div>
  )
}

function ClassChipLinks({ cohorts }: { cohorts: ClassCohort[] }) {
  const sorted = sortedClassCohorts(cohorts || [])
  if (!sorted.length) return <p className="class-mapping-warning">Class mapping pending.</p>

  return (
    <div className="class-chip-row team-class-chip-row" aria-label="Represented classes">
      {sorted.map((cohort) => <Link key={cohort.key} to={`/classes/${classRouteKey(cohort.key)}`}>{cohort.displayName}</Link>)}
    </div>
  )
}

function TeamGameList({ games, team }: { games: Game[]; team: Team }) {
  return (
    <div className="team-game-list">
      {games.map((game) => {
        const opponent = game.homeTeamId === team.id ? game.awayTeam : game.homeTeam
        const scoreReady = game.homeScore !== null && game.awayScore !== null
        const teamScore = game.homeTeamId === team.id ? game.homeScore : game.awayScore
        const opponentScore = game.homeTeamId === team.id ? game.awayScore : game.homeScore
        const result = gameResultLabel(game)

        return (
          <article key={game.id} className="team-game-row">
            <div>
              <span>{formatGuamDateTime(game.startTime)}</span>
              <strong>{game.homeTeamId === team.id ? 'vs' : 'at'} {opponent?.displayName || 'Opponent TBD'}</strong>
              <small>{game.venue || DEFAULT_GAME_VENUE}{game.bracketCode ? ` · ${game.bracketCode}` : ''}</small>
              {result && <small>{result}</small>}
            </div>
            <div className="team-game-score"><StatusBadge status={game.status} />{scoreReady && <strong>{teamScore}–{opponentScore}</strong>}</div>
          </article>
        )
      })}
    </div>
  )
}

function RosterList({ entries }: { entries: RosterEntry[] }) {
  return (
    <div className="profile-roster-list">
      {entries.map((entry) => (
        <div key={entry.id}>
          <span>{entry.jerseyNumber ? `#${entry.jerseyNumber}` : 'Roster'}</span>
          <strong>{entry.name}</strong>
          {(entry.nickname || entry.position) && <small>{[entry.nickname && `“${entry.nickname}”`, entry.position].filter(Boolean).join(' · ')}</small>}
        </div>
      ))}
    </div>
  )
}

function CoverageList({ articles }: { articles: Article[] }) {
  return (
    <div className="compact-list">
      {articles.slice(0, 6).map((article) => (
        <a key={article.id} className="compact-row" href={article.url} target="_blank" rel="noreferrer">
          <span>{article.source}</span>
          <strong>{article.title}</strong>
          <small>Open source <IconExternal /></small>
        </a>
      ))}
    </div>
  )
}

function activeRoster(entries?: RosterEntry[]) {
  return (entries || []).filter((entry) => entry.active)
}

function nextUpcomingGame(games: Game[]) {
  const now = Date.now()
  return games
    .filter((game) => game.status !== 'final' && new Date(game.startTime).getTime() >= now)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())[0] || null
}

function teamGameLabel(game: Game) {
  return `${game.awayTeam?.displayName || 'Away team'} at ${game.homeTeam?.displayName || 'Home team'}`
}
