import { Link, useParams } from 'react-router-dom'
import { api } from '../../lib/api'
import { representedClassesLabel } from '../../lib/classes'
import { formatGuamDateTime } from '../../lib/datetime'
import { DEFAULT_GAME_VENUE, gameResultLabel } from '../../lib/games'
import { classDisplayLabel, classKeyFromRoute, classRouteKey, publicSourceLabel } from '../../lib/history'
import { useAsync } from '../../lib/hooks'
import type { Article, Game, Team, TournamentChampion } from '../../lib/types'
import { EmptyState, LoadingState, PageHeader, Panel, SectionUnavailable, StatusBadge } from '../../components/ui'
import { IconArrowRight, IconExternal } from '../../components/Icons'
import { ArticleThumb } from '../../components/ArticleThumb'
import { softenShoutedTitle } from '../../lib/titleCase'

export function ClassProfilePage() {
  const { classKey = '' } = useParams()
  const { data, loading, error, errorStatus, reload } = useAsync(async () => {
    if (!classKey) throw new Error('Class archive not found')
    return api.publicClass(classKey)
  }, [classKey])

  if (loading && !data) return <LoadingState label="Loading class archive" />
  if (error) {
    if (errorStatus === 404) {
      return (
        <div className="page-stack class-profile-page">
          <PageHeader
            eyebrow="Class archive"
            title="Class archive not found"
            description="No class archive matches this link."
            actions={<Link className="btn secondary" to="/history">Back to history <IconArrowRight /></Link>}
          />
          <EmptyState
            title="Class archive not found"
            description="Browse the tournament history timeline to pick an alumni class."
            action={<Link className="btn secondary" to="/history">Browse history</Link>}
          />
        </div>
      )
    }

    return (
      <div className="page-stack class-profile-page">
        <PageHeader
          eyebrow="Class archive"
          title={classDisplayLabel(classKeyFromRoute(classKey))}
          description="Class archive details require a live API connection."
          actions={<Link className="btn secondary" to="/history">Back to history <IconArrowRight /></Link>}
        />
        <SectionUnavailable
          title="Class archive is temporarily unavailable"
          description={error}
          onRetry={reload}
          action={<Link className="btn secondary" to="/history">Browse offline champions</Link>}
        />
      </div>
    )
  }
  if (!data) return <EmptyState title="Class archive unavailable" />

  const profile = data.classProfile
  const canonicalKey = classKeyFromRoute(profile.classKey)
  const components = canonicalKey.split('/').filter(Boolean)
  const latestTeam = data.teams[0]
  const finalGames = data.games.filter((game) => game.status === 'final')
  const titleDetail = profile.titleYears.length ? `Latest ${profile.titleYears[0]}` : 'No titles verified yet'
  const titleIds = new Set(data.titleRecords.map((record) => record.id))
  const distinctRelatedTitles = data.relatedTitleRecords.filter((record) => !titleIds.has(record.id))
  const showRelatedPanel = components.length > 1 || distinctRelatedTitles.length > 0

  return (
    <div className="page-stack class-profile-page">
      <PageHeader
        eyebrow="Class archive"
        title={profile.displayName || classDisplayLabel(profile.classKey)}
        description={classArchiveDescription(canonicalKey, profile.titleCount)}
        actions={
          <>
            <Link className="btn secondary" to="/history">Back to history <IconArrowRight /></Link>
            {latestTeam && <Link className="btn primary" to={`/teams/${latestTeam.id}`}>Latest team page</Link>}
          </>
        }
      />

      <section className="class-banner-row" aria-label={`${profile.displayName || classDisplayLabel(profile.classKey)} record`}>
        <div className="class-banner" aria-hidden="true">
          <span className="class-banner-year">{components.map((component) => `'${component}`).join(' ')}</span>
          <span className="class-banner-titles">
            {profile.titleYears.length ? profile.titleYears.slice(0, 4).join(' · ') : 'FD'}
          </span>
        </div>
        <dl className="class-record">
          <div className="class-record-item class-record-item--gold"><dt>Titles</dt><dd>{profile.titleCount}</dd><small>{titleDetail}</small></div>
          <div className="class-record-item"><dt>Team entries</dt><dd>{profile.teamCount}</dd><small>{profile.latestTournamentYear ? `Latest ${profile.latestTournamentYear}` : 'No team rows yet'}</small></div>
          <div className="class-record-item"><dt>Games tracked</dt><dd>{data.games.length}</dd><small>{`${finalGames.length} final`}</small></div>
          <div className="class-record-item"><dt>Coverage</dt><dd>{data.articles.length}</dd><small>linked articles</small></div>
        </dl>
      </section>

      <div className="class-profile-note">
        <p>
          <strong>{components.length > 1 ? 'Combined class record.' : 'Individual class record.'}</strong>{' '}
          {components.length > 1
            ? `${profile.displayName} is preserved as its original team entry, and shared titles also credit ${components.map(classDisplayLabel).join(' and ')}.`
            : 'This page includes solo titles plus shared-team credits for every combined entry that represented this class.'}
        </p>
        {components.length > 1 && (
          <div className="class-chip-row">
            {components.map((component) => <Link key={component} to={`/classes/${classRouteKey(component)}`}>{classDisplayLabel(component)}</Link>)}
          </div>
        )}
      </div>

      <div className={showRelatedPanel ? 'split-grid class-profile-split' : 'page-stack'}>
        <Panel>
          <div className="section-heading"><h2>Title history</h2><span>{data.titleRecords.length}</span></div>
          {!data.titleRecords.length ? <EmptyState title="No verified titles" description="Champion records are still being verified for this class archive." /> : <TitleRecordList records={data.titleRecords} />}
        </Panel>
        {showRelatedPanel && (
          <Panel>
            <div className="section-heading"><h2>{components.length > 1 ? 'Individual class links' : 'Combined class context'}</h2><span>{components.length > 1 ? components.length : distinctRelatedTitles.length}</span></div>
            {components.length > 1 ? (
              <div className="class-link-list">
                {components.map((component) => <Link key={component} to={`/classes/${classRouteKey(component)}`}>{classDisplayLabel(component)}<IconArrowRight /></Link>)}
              </div>
            ) : (
              <TitleRecordList records={distinctRelatedTitles} compact />
            )}
          </Panel>
        )}
      </div>

      <div className="split-grid class-profile-split">
        <Panel>
          <div className="section-heading"><h2>Tournament teams</h2><span>{data.teams.length}</span></div>
          {!data.teams.length ? <EmptyState title="Team rows pending" description="This class does not have tournament team data loaded yet." /> : <TeamArchiveList teams={data.teams} />}
        </Panel>
        <Panel>
          <div className="section-heading"><h2>Recent games</h2><span>{data.games.length}</span></div>
          {!data.games.length ? <EmptyState title="Schedule archive pending" description="Games for this class will appear when historical schedules are loaded." /> : <ClassGameList games={data.games.slice(0, 8)} classKey={canonicalKey} />}
        </Panel>
      </div>

      <Panel>
        <div className="section-heading"><h2>Coverage involving this class</h2><span>{data.articles.length}</span></div>
        {!data.articles.length ? <EmptyState title="Coverage pending" description="Class-specific and title-year coverage will appear here as sources are linked." /> : <CoverageList articles={data.articles} />}
      </Panel>
    </div>
  )
}

function TitleRecordList({ records, compact = false }: { records: TournamentChampion[]; compact?: boolean }) {
  return (
    <div className={compact ? 'title-history-list compact-title-history-list' : 'title-history-list'}>
      {records.map((record) => (
        <Link key={record.id} to={`/history/${record.year}`} className="title-history-row">
          <strong>{record.label}</strong>
          <span>{titleRecordSubhead(record)}</span>
          <small>{record.score ? `${record.score} · ` : ''}{publicSourceLabel(record.source)}</small>
        </Link>
      ))}
    </div>
  )
}

function TeamArchiveList({ teams }: { teams: Team[] }) {
  return (
    <div className="class-team-list">
      {teams.map((team) => (
        <Link key={team.id} to={`/teams/${team.id}`}>
          <span>{team.tournamentYear ? `${team.tournamentYear} entry` : team.classYearLabel}</span>
          <strong>{team.displayName}</strong>
          <small>{team.division || 'Division pending'} · {representedClassesLabel(team)}<IconArrowRight /></small>
        </Link>
      ))}
    </div>
  )
}

function ClassGameList({ games, classKey }: { games: Game[]; classKey: string }) {
  return (
    <div className="team-game-list">
      {games.map((game) => {
        const homeMatches = teamMatchesClass(game.homeTeam, classKey)
        const opponent = homeMatches ? game.awayTeam : game.homeTeam
        const result = gameResultLabel(game)
        return (
          <article key={game.id} className="team-game-row">
            <div>
              <span>{formatGuamDateTime(game.startTime)}</span>
              <strong>{homeMatches ? 'vs' : 'at'} {opponent?.displayName || 'Opponent TBD'}</strong>
              <small>{game.venue || DEFAULT_GAME_VENUE}{game.division ? ` · ${game.division}` : ''}</small>
              {result && <small>{result}</small>}
            </div>
            <div className="team-game-score"><StatusBadge status={game.status} /></div>
          </article>
        )
      })}
    </div>
  )
}

function teamMatchesClass(team: Game['homeTeam'], classKey: string) {
  if (!team) return false
  if (team.classCohorts?.some((cohort) => cohort.key === classKey)) return true
  return classKeyFromRoute(team.displayName || team.classYearLabel) === classKey
}

function CoverageList({ articles }: { articles: Article[] }) {
  return (
    <div className="article-grid class-coverage-grid">
      {articles.slice(0, 6).map((article) => (
        <a key={article.id} className="article-card" href={article.url} target="_blank" rel="noreferrer">
          <ArticleThumb src={article.imageUrl} source={article.source} year={article.tournamentYear} />
          <div>
            <span>{article.source}</span>
            <h2>{softenShoutedTitle(article.title)}</h2>
            {article.excerpt && <p>{article.excerpt}</p>}
            <small>Open source <IconExternal /></small>
          </div>
        </a>
      ))}
    </div>
  )
}

function classArchiveDescription(classKey: string, titles: number) {
  const isCombined = classKey.includes('/')
  const titleCopy = titles === 1 ? '1 verified title' : `${titles} verified titles`
  return `${titleCopy}. ${isCombined ? 'This combined team-entry archive preserves the original roster grouping.' : 'This individual class archive includes solo and shared-team title credits.'}`
}

function titleRecordSubhead(record: TournamentChampion) {
  const bracket = championBracketLabel(record)
  return record.runnerUpLabel ? `${bracket} · Runner-up: ${record.runnerUpLabel}` : bracket
}

function championBracketLabel(record: TournamentChampion) {
  if (record.bracket === 'maroon') return 'Maroon champion'
  if (record.bracket === 'gold') return 'Gold champion'
  if (record.bracket === 'platinum') return 'Platinum champion'
  return record.primary ? 'Primary champion' : 'Champion record'
}
