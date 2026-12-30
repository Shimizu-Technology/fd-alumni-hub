import { Fragment, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ClassBanner } from '../../components/public/ClassBanner'
import { LegacyFacts, LegacyHeadline, ShareBanner } from '../../components/public/ClassFinder'
import { IconArrowRight } from '../../components/Icons'
import { GameRow } from '../../components/public/Games'
import { Band, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { PhotoWall } from '../../components/public/PhotoWall'
import { StoryList } from '../../components/public/Stories'
import { PayLinks, usePayLinks } from '../../components/public/PayLinks'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { namesClass, pressStories } from '../../lib/articles'
import { classLegacy, mergeChampionRecords } from '../../lib/classLegacy'
import { graduationYearForClassKey } from '../../lib/classes'
import { hasResult, isPlaceholderTeam, teamName } from '../../lib/gameView'
import { canonicalClassKey, classDisplayLabel, classKeyFromRoute } from '../../lib/history'
import { useAsync } from '../../lib/hooks'
import { classPhotos, wallPhotos } from '../../lib/photos'
import { tournamentPhase } from '../../lib/season'
import { usePageTitle } from '../../lib/usePageTitle'
import { classesForTeamName } from '../../lib/teamNames'
import type { Team } from '../../lib/types'

const firstScores = 8

export function ClassProfilePage() {
  const { classKey = '' } = useParams()
  const { siteMode } = useSiteMode()
  const [everyScore, setEveryScore] = useState<string | null>(null)
  // The server reads "430-5" as two numbers, so a team name we know is asked for by its classes.
  const askFor = classesForTeamName(classKey) ? classKeyFromRoute(classKey).replaceAll('/', '-') : classKey
  const page = useAsync(async () => ({ key: classKey, payload: await api.publicClass(askFor) }), [askFor])
  const { data: raw, loading, error, errorStatus, reload } = page
  const data = raw?.key === classKey ? raw.payload : null
  // These games are from many years. Only this season's can still have a ticket.
  const season = siteMode.tournament
  const check = usePayLinks(page, data, { season })
  // Every championship, not only the ones this class won, so a lost final shows up too.
  const { data: champions, error: championsFailed, loading: findingChampions, reload: reloadChampions } = useAsync(() => api.publicChampions(), [])
  // The class feed only has stories from years this class has games on file. The full list has the rest.
  const { data: archive, error: storiesFailed, loading: findingStories, reload: reloadStories } = useAsync(() => api.publicArticles({ archive: true, limit: 200 }), [])
  // Teams also go by names: MMX is 2010 and AD7 is 1987. A name we don't know yet waits for the server.
  const resolved = canonicalClassKey(data?.classProfile?.classKey)
  const key = resolved || (askFor !== classKey || /^(\d{4}|\d{2})([-/](\d{4}|\d{2}))*$/.test(classKey) ? classKeyFromRoute(classKey) : '')
  // A name such as MMX or 12 Pack says which class it is only after the server answers.
  usePageTitle(key ? classDisplayLabel(key) : loading ? null : errorStatus === 404 ? 'Class not found' : 'Class archive')
  const parts = key.split('/').filter((part) => /^\d{2}$/.test(part))
  const years = parts.flatMap((part) => graduationYearForClassKey(part) ?? [])
  const records = useMemo(() => {
    const live = [...(champions?.championRecords || []), ...(data?.titleRecords || [])]
    return mergeChampionRecords([...new Map(live.map((record) => [record.id, record])).values()])
  }, [champions, data?.titleRecords])
  const back = { to: '/history', label: 'History' }

  if (!years.length && loading) return <><PageTop title="Class archive" back={back} /><Loading label="Finding this class" /></>
  if (!years.length && error && errorStatus !== 404) {
    return (
      <>
        <PageTop title="Class archive" back={back} />
        <Band tone="wall"><Trouble title="This class didn’t load" onRetry={reload} action={<More to="/history#find-your-class">Find your class</More>} /></Band>
      </>
    )
  }
  if (!years.length) {
    return (
      <>
        <PageTop title="Class not found" back={back} />
        <Band tone="wall"><Trouble title="We don’t have a class by that name" action={<More to="/history#find-your-class">Find your class</More>} /></Band>
      </>
    )
  }

  // A class the database hasn't met still gets its page: that is what a 404 means here.
  const unknown = errorStatus === 404
  const legacies = years.map((year) => classLegacy(year, records))
  const single = legacies.length === 1 ? legacies[0] : null
  const name = classDisplayLabel(key)
  const photos = [...new Map(parts.flatMap(classPhotos).filter((note) => parts.every((part) => note.classes?.includes(part))).map((note) => [note.url, note])).values()]
  const scored = (data?.games || []).filter(hasResult)
  const next = (data?.games || []).map((game) => (game.tournamentId === season?.id ? game : { ...game, ticketUrl: null })).filter((game) => !hasResult(game) && Date.parse(game.startTime) > Date.now()).sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))
  const recent = [...scored].sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime))
  // Keep the ones about them.
  const everyStory = [...new Map([...(archive?.articles || []), ...(data?.articles || [])].map((article) => [article.url, article])).values()]
    .sort((a, b) => (Date.parse(b.publishedAt || '') || Date.UTC(b.tournamentYear || 0, 6)) - (Date.parse(a.publishedAt || '') || Date.UTC(a.tournamentYear || 0, 6)))
  const stories = pressStories(everyStory).filter((article) => legacies.some((legacy) => namesClass(article, legacy.key, legacy.year)))
  const hosting = siteMode.tournament && parts.includes(siteMode.hostCampaign?.hostClass?.key || '') ? `${tournamentPhase(siteMode.tournament) === 'after' ? 'Hosted' : 'Hosting'} in ${siteMode.tournament.year}` : null
  const missing = [
    { what: 'teams and games', failed: Boolean(error) && !unknown, again: reload },
    { what: 'championship results', failed: Boolean(championsFailed) && !findingChampions, again: reloadChampions },
    { what: 'stories', failed: Boolean(storiesFailed) && !findingStories, again: reloadStories },
  ].filter(({ failed }) => failed)
  // Only say there's nothing once the page has loaded and there really is nothing.
  const nothing = !(loading && !data) && !findingStories && !storiesFailed && !stories.length && (!error || unknown) && !photos.length && !scored.length && !next.length && !data?.teams.length

  return (
    <PayLinks check={check}>
      <section className={`class-top fd-band--wall${single ? '' : ' class-top--many'}`}>
        <div className="fd-wrap class-top-grid">
          <div className="class-top-banners">
            {legacies.map((legacy) => (
              <div className="banner-hang" key={legacy.year}>
                {single ? <ClassBanner legacy={legacy} /> : <Link to={`/classes/${legacy.key}`} aria-label={`Class of ${legacy.year}`}><ClassBanner legacy={legacy} /></Link>}
              </div>
            ))}
          </div>
          <div className="class-top-copy">
            <Link className="page-top-back" to={back.to}><IconArrowRight size={16} /> {back.label}</Link>
            <h1 className="fd-h1">{name.split('/').map((part, index) => <Fragment key={part}>{index > 0 && <>/<wbr /></>}{part}</Fragment>)}</h1>
            {single && <LegacyHeadline legacy={single} />}
            {hosting && <p className="legacy-host">{hosting}</p>}
            {single ? <><LegacyFacts legacy={single} limit={12} /><ShareBanner legacy={single} /></>
              : <p className="fd-lead">These classes played as one team. A shared title counts for each of them.</p>}
          </div>
        </div>
      </section>
      {missing.length > 0 && <StaleNote onRetry={() => missing.forEach(({ again }) => void again())}>{missingSentence(missing.map(({ what }) => what))}</StaleNote>}
      {loading && !data && <Loading label="Loading teams and games" />}

      {next.length > 0 && <Band tone="wall" title="Next games"><div className="game-list game-list--grid">{next.slice(0, 6).map((game) => <GameRow key={game.id} game={game} showDate="year" />)}</div></Band>}
      {photos.length > 0 && (
        <Band tone="night" title="Photos">
          <PhotoWall label="photo" step={9} lead={photos.length > 3} photos={wallPhotos(photos.map((note) => ({ ...note, imageUrl: note.url }))).map((note) => ({ url: note.url, caption: note.alt || `${name}, ${note.year}`, credit: note.credit }))} />
        </Band>
      )}
      {recent.length > 0 && (
        <Band tone="wall" title="Scores on record">
          <div className="game-list game-list--grid">{recent.slice(0, everyScore === classKey ? undefined : firstScores).map((game) => <GameRow key={game.id} game={game} showDate="year" />)}</div>
          {recent.length > firstScores && everyScore !== classKey && <p className="fd-more"><button type="button" className="fd-btn fd-btn--line" onClick={() => setEveryScore(classKey)}>Show all {recent.length} games</button></p>}
        </Band>
      )}
      {Boolean(data?.teams.some((team) => !isPlaceholderTeam(team))) && <Band tone="paint" title="Teams"><TeamYears teams={data!.teams} /></Band>}
      {stories.length > 0 && <Band tone="wall" title="Stories"><StoryList articles={stories} step={5} showYear /></Band>}
      {nothing && (
        <Band tone="paint" tight>
          <p className="fd-lead">No scores are on file for the {name} yet. The archive goes back to 1985 and is still being filled in.</p>
        </Band>
      )}
    </PayLinks>
  )
}

/** "Championship results and stories for this class didn’t load." */
function missingSentence(parts: string[]) {
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]
  return `${list[0].toUpperCase()}${list.slice(1)} for this class didn’t load.`
}

function TeamYears({ teams }: { teams: Team[] }) {
  const sorted = teams.filter((team) => !isPlaceholderTeam(team)).sort((a, b) => (b.tournamentYear || 0) - (a.tournamentYear || 0))
  return (
    <ul className="team-years">
      {sorted.map((team) => (
        <li key={team.id}><Link to={`/teams/${team.id}`}><strong>{team.tournamentYear || ''}</strong><span>Played as {teamName(team)}</span></Link></li>
      ))}
    </ul>
  )
}
