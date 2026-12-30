import { useEffect, useState } from 'react'
import { FinalBoard } from '../../components/public/FinalBoard'
import { Link, useLocation, useParams } from 'react-router-dom'
import { VideoCards } from '../../components/public/Videos'
import { GameRow } from '../../components/public/Games'
import { Band, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { Photo } from '../../components/public/Photo'
import { PayLinks, usePayLinks } from '../../components/public/PayLinks'
import { PhotoWall } from '../../components/public/PhotoWall'
import { StoryList } from '../../components/public/Stories'
import { SponsorLogos } from './SponsorsPage'
import { poolProgress, StandingsTable } from './StandingsPage'
import { api } from '../../lib/api'
import { pressStories } from '../../lib/articles'
import { publicNote, recordTag, tidyFeat } from '../../lib/classLegacy'
import { formatTournamentWindow, hasScore } from '../../lib/games'
import { countsInStandings, gameView, hasResult, withoutFilledSlots } from '../../lib/gameView'
import { publicSourceLabel } from '../../lib/history'
import { useAsync } from '../../lib/hooks'
import { isFromServer } from '../../lib/savedCopy'
import { isRealPhoto, photoCredit, photoNote, wallPhotos } from '../../lib/photos'
import { tournamentPhase } from '../../lib/season'
import { staticChampionRecords, staticChampionsForYear } from '../../lib/staticChampions'
import { softenShoutedTitle } from '../../lib/titleCase'
import type { Article, Game, MediaAsset, Tournament, TournamentChampion } from '../../lib/types'
import { safeHttpsHref } from '../../lib/urls'
import { Out } from '../../components/public/kit'

/** The finals and the nights just before them. */
const firstGames = 12
const archiveYears = [...new Set(staticChampionRecords().map((record) => record.year))].sort((a, b) => a - b)

export function HistoryDetailPage() {
  const { hash } = useLocation()
  const [allGamesYear, setAllGamesYear] = useState<number | null>(null)
  const { year = '' } = useParams()
  const numericYear = parseArchiveYear(year)
  // The games are read apart from the rest: a game still to come can have a ticket link, which needs a fresh answer.
  // The table comes with them and only shows beside the games it was read with, so the two always agree. If either
  // one is missing or a saved copy, there is no table until both can be read again.
  const schedulePage = useAsync(async () => {
    if (!numericYear) return null
    const [payload, table] = await Promise.all([api.publicSchedule({ year: numericYear }), api.publicStandings({ year: numericYear }).catch(() => null)])
    return { year: numericYear, payload, table: isFromServer(payload) && isFromServer(table) ? table : null }
  }, [numericYear])
  const table = schedulePage.data?.year === numericYear ? schedulePage.data.table : null
  const schedule = schedulePage.data?.year === numericYear ? schedulePage.data.payload : null
  const gamesFailed = schedulePage.read?.ok === false
  const check = usePayLinks(schedulePage, schedule, { season: schedule?.tournament })
  const { data, error, reload } = useAsync(async () => {
    if (!numericYear) throw new Error('Choose a valid tournament year')
    const [champions, articles, media, sponsors] = await Promise.allSettled([
      api.publicChampions({ year: numericYear }),
      api.publicArticles({ year: numericYear, limit: 200 }),
      api.publicMedia({ year: numericYear, limit: 200 }),
      api.publicSponsors({ year: numericYear }),
    ])
    return {
      year: numericYear,
      champions: value(champions)?.championRecords || staticChampionsForYear(numericYear),
      articles: value(articles)?.articles || [],
      media: value(media)?.mediaAssets || [],
      sponsors: value(sponsors)?.sponsors || [],
      tournament: value(articles)?.tournament || value(media)?.tournament || null,
      failed: [
        champions.status === 'rejected' && 'champions',
        articles.status === 'rejected' && 'stories',
        media.status === 'rejected' && 'photos',
      ].filter(Boolean) as string[],
    }
  }, [numericYear])
  // Shown together, so nothing that arrives late pushes the rest down.
  const archive = data?.year === numericYear && (schedule || gamesFailed) ? data : null

  useEffect(() => {
    if (archive && hash.startsWith('#archive-video-')) document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'start' })
  }, [archive, hash])

  const back = { to: '/history', label: 'Every year' }
  if (!numericYear || (error && !archive)) {
    return (
      <>
        <PageTop title="Tournament year" back={back} />
        <Band tone="wall"><Trouble title={numericYear ? 'This year didn’t load' : 'That isn’t a tournament year'} onRetry={numericYear ? reload : undefined} action={<More to="/history">Pick a year</More>} /></Band>
      </>
    )
  }

  // The bundled record names the champion while the rest loads.
  const champions = archive?.champions || staticChampionsForYear(numericYear)
  const main = champions.find((record) => record.primary && record.status === 'completed') || champions.find((record) => record.status === 'completed') || champions[0]
  const tournament = (archive && (schedule?.tournament || table?.tournament || archive.tournament)) || null
  const games = withoutFilledSlots((archive && schedule?.games) || [])
  const scored = games.filter(hasResult)
  const unscored = games.filter((game) => !hasResult(game))
  const showAll = allGamesYear === numericYear
  // One division can crown its champion while the others still play, so a champion alone doesn't end a year.
  const phase = tournamentPhase(tournament)
  const playing = tournament?.status !== 'completed' && phase !== 'after' && (tournament?.status === 'live' || phase === 'during')
  const over = !playing && (tournament?.status === 'completed' || Boolean(main))
  const listed = (over ? scored : games).slice().reverse()
  const photos = (archive?.media || []).filter(isRealPhoto)
  const uniquePhotos = photos.filter((photo, index) => !photoNote(photo.imageUrl)?.same && photos.findIndex((other) => other.imageUrl === photo.imageUrl) === index)
  const cover = yearCover(uniquePhotos)
  // The page already opens on the cover, so the wall below shows the others.
  const wall = wallPhotos(uniquePhotos).filter((photo) => photo !== cover || uniquePhotos.length === 1)
  // During play the table is as good as the scores so far, and says how many that is. Once the year is
  // finished, one built from some of the scores contradicts the games above it, so only a complete one shows.
  const { scoredPoolGames: scoredPool = 0, totalPoolGames: totalPool } = (archive && table?.scoreCoverage) || {}
  const finished = over || phase === 'after'
  const poolGames = games.filter((game) => game.phase === 'pool')
  const complete = poolGames.length > 0 && scoredPool === poolGames.length && poolGames.every(hasResult)
  // A final can land between the two reads. Then they disagree, and there is no table until they are read again.
  // The API can leave out a few more games than we can tell, so that many finals may be missing from its count.
  const counted = poolGames.filter(countsInStandings)
  const finals = counted.filter((game) => game.status === 'final' && (hasScore(game) || (game.resultOutcome === 'forfeit' && Boolean(game.officialWinnerTeamId)))).length
  const leftOut = Math.max(0, counted.length - (totalPool ?? 0))
  const agrees = finished || !totalPool || (scoredPool <= finals && scoredPool >= finals - leftOut)
  const failed = [gamesFailed && 'games', schedule && !(table && agrees) && 'standings', ...(archive?.failed || [])].filter(Boolean)
  const played = agrees && (finished ? complete : scoredPool > 0) ? (archive && table?.standings) || [] : []
  const stories = pressStories(archive?.articles)
  const videos = (archive?.media || []).filter((asset) => asset.mediaType === 'video')
  const empty = archive && !failed.length && main?.status !== 'cancelled' && !games.length && !archive.articles.length && !archive.media.length

  return (
    <PayLinks check={check}>
      <PageTop
        back={back}
        title={yearTitle(numericYear, champions, main)}
        lead={yearLead(tournament, main?.status === 'cancelled', games.length > 0)}
        media={cover && <Photo url={cover.imageUrl} ratio={isWide(cover) ? '16 / 9' : '3 / 2'} eager sizes="(min-width: 900px) 46vw, 100vw" credit={photoCredit(cover)} />}
      />
      {archive && failed.length > 0 && <StaleNote onRetry={() => { void reload(); void schedulePage.reload() }}>Some of this page didn’t load: {failed.join(', ')}.</StaleNote>}

      {champions.length > 0 && (
        <Band tone="night" tight>
          <h2 className="sr-only">Champions</h2>
          <div className="year-champions">
            {champions.map((record) => <ChampionCard key={record.id} record={record} articles={stories} videos={videos} />)}
          </div>
        </Band>
      )}
      {!archive && <Loading label={`Loading ${numericYear} games, photos and stories`} />}

      {games.length > 0 && (
        <Band tone="wall" title={over ? 'Scores' : 'Games'} lead={over && unscored.length ? scoresOnRecord(scored, games.length) : undefined}>
          <div className="game-list game-list--grid">
            {listed.slice(0, showAll ? undefined : firstGames).map((game) => <GameRow key={game.id} game={game} showDate="year" />)}
          </div>
          {listed.length > firstGames && !showAll && <p className="fd-more"><button type="button" className="fd-btn fd-btn--line" onClick={() => setAllGamesYear(numericYear)}>Show all {listed.length} games</button></p>}
          {over && unscored.length > 0 && (
            <details className="fd-details">
              <summary>Show the {unscored.length} games without a result</summary>
              <div className="game-list game-list--grid">{unscored.map((game) => <GameRow key={game.id} game={game} showDate="year" />)}</div>
            </details>
          )}
        </Band>
      )}

      {wall.length > 0 && (
        <Band tone={games.length ? 'night' : 'wall'} title="Photos">
          <PhotoWall label="photo" step={9} lead photos={wall.map((asset) => ({ url: asset.imageUrl!, caption: photoCaption(asset), credit: photoCredit(asset), href: safeHttpsHref(asset.articleUrl) }))} />
        </Band>
      )}

      {played.length > 0 && (
        <Band tone="paint" title="Pool standings" lead={finished ? undefined : poolProgress(scoredPool, totalPool)}>
          <StandingsGroups standings={played} />
        </Band>
      )}

      {videos.length > 0 && <Band tone={!played.length && (wall.length > 0 || !games.length) ? 'paint' : 'night'} title="Video"><VideoCards videos={videos} /></Band>}

      {stories.length > 0 && (
        <Band tone="wall" title="Stories"><StoryList articles={stories} step={6} without={cover?.imageUrl} /></Band>
      )}

      {Boolean(archive?.sponsors.length) && <Band tone="paint" title="Sponsors"><SponsorLogos sponsors={archive!.sponsors} /></Band>}

      {empty && <Band tone="wall" tight><p className="fd-lead">No games, photos or stories from {numericYear} are on file yet.</p></Band>}
      <YearNav year={numericYear} />
    </PayLinks>
  )
}

/** Some finals only have a winner on file, so they aren't counted as scores. */
function scoresOnRecord(results: Game[], total: number) {
  const scores = results.filter((game) => gameView(game).scored).length
  const winners = results.length - scores
  return `${scores} of ${total} games ${scores === 1 ? 'has' : 'have'} a score on record.${winners ? ` ${winners} more ${winners === 1 ? 'lists' : 'list'} only the winner.` : ''}`
}

function value<T>(result: PromiseSettledResult<T>) {
  return result.status === 'fulfilled' ? result.value : null
}

function parseArchiveYear(year: string) {
  if (!/^\d{4}$/.test(year)) return null
  const parsed = Number(year)
  return parsed >= 1900 && parsed <= 2200 ? parsed : null
}

function yearTitle(year: number, records: TournamentChampion[], main?: TournamentChampion) {
  if (main?.status === 'cancelled') return `${year}: no tournament`
  const editions = records.filter((record) => record.editionLabel)
  if (editions.length > 1) return `${year}: ${editions.length} tournaments in one year`
  return `${year} tournament`
}

/**
 * "Jul 3–30, 2026. Hosted by the Class of 2016, “Summer of Sixteen”."
 * Dates on file for years without any games are placeholders or guesses, so they
 * stay off the page. So do edition numbers: the papers counted differently (the 30th in
 * 2015, the 43rd in 2026).
 */
function yearLead(tournament: Tournament | null, cancelled: boolean, hasGames: boolean) {
  if (!tournament) return undefined
  const host = tournament.hostClassLabel && `Hosted by the ${tournament.hostClassLabel}`
  const parts = [
    !cancelled && tournament.status !== 'cancelled' && hasGames && formatTournamentWindow(tournament),
    [host, tournament.theme && `“${tournament.theme}”`].filter(Boolean).join(', '),
  ].filter(Boolean)
  return parts.length ? `${parts.join('. ')}.` : undefined
}

/** A team or crowd picture first; any real photo otherwise. */
function yearCover(photos: MediaAsset[]) {
  const usable = photos.filter((asset) => (photoNote(asset.imageUrl)?.w || 0) >= 800)
    // Wide pictures first, and one that another page already uses last.
    .sort((a, b) => Number(isTall(a)) - Number(isTall(b)) || Number(Boolean(photoNote(a.imageUrl)?.page)) - Number(Boolean(photoNote(b.imageUrl)?.page)))
  return usable.find((asset) => photoNote(asset.imageUrl)?.kind === 'team')
    || usable.find((asset) => ['action', 'crowd'].includes(photoNote(asset.imageUrl)?.kind || ''))
    || null
}

/** A wide team photo keeps the players at both ends. */
function isWide(asset: MediaAsset) {
  const note = photoNote(asset.imageUrl)
  return Boolean(note?.w && note.h) && note!.w! / note!.h! > 1.7
}

function isTall(asset: MediaAsset) {
  const note = photoNote(asset.imageUrl)
  return (note?.h || 0) > (note?.w || 0)
}

/** Imported titles are often a headline or a file name; the written note reads better. */
export function photoCaption(asset: MediaAsset) {
  const note = photoNote(asset.imageUrl)
  if (note?.alt) return note.alt
  const title = softenShoutedTitle(asset.title.replace(/\s+image(?:\s+\d+)?$/i, '').replace(/&#0?39;/g, '’'))
  const caption = asset.caption && !/historical image|^imported from/i.test(asset.caption) ? asset.caption : null
  return caption && caption.length < 90 ? caption : title
}

/** Who to thank for a result. Our own files aren't a source anyone can look up. */
function namedSource(source?: string | null) {
  const label = publicSourceLabel(source)
  return /\b(archive|graphic|spreadsheet)\b/i.test(label) ? '' : label
}

function ChampionCard({ record, articles, videos }: { record: TournamentChampion; articles: Article[]; videos: MediaAsset[] }) {
  const note = publicNote(record)
  if (record.status === 'cancelled') return <p className="fd-lead">{record.notes || 'The tournament was cancelled.'}</p>
  const recap = safeHttpsHref(articles.find((article) => article.id === record.recapArticleId)?.url || record.sourceUrl)
  const highlight = videos.find((video) => video.id === record.highlightVideoId)
  const tag = recordTag(record)
  return (
    <FinalBoard record={record} label={tag ? `${tag} champions` : 'Champions'}>
      {(record.mvpName || record.mvpNote) && <p>{record.mvpName && <strong>{record.mvpName}{record.mvpNote ? ': ' : ''}</strong>}{tidyFeat(record.mvpNote)}</p>}
      {note && <p>{note}</p>}
      {(recap || highlight) && (
        <div className="fd-actions">
          {recap && <Out href={recap}>Read the story</Out>}
          {highlight && <a className="fd-link" href={`#archive-video-${highlight.id}`}>Watch highlights</a>}
        </div>
      )}
      {!recap && namedSource(record.source) && <p className="source-line">Source: {namedSource(record.source)}</p>}
    </FinalBoard>
  )
}

function StandingsGroups({ standings }: { standings: Parameters<typeof StandingsTable>[0]['standings'] }) {
  const divisions = [...new Set(standings.map((standing) => standing.team.division || ''))]
  return (
    <div className="standings-groups">
      {divisions.map((division) => {
        const rows = standings.filter((standing) => (standing.team.division || '') === division)
        return <section key={division || 'all'}><h3 className="fd-h3">{division || 'All teams'}</h3><StandingsTable standings={rows} label={`${division || 'Pool'} standings`} limit={8} /></section>
      })}
    </div>
  )
}

function YearNav({ year }: { year: number }) {
  const older = [...archiveYears].reverse().find((option) => option < year)
  const newer = archiveYears.find((option) => option > year)
  return (
    <nav className="year-nav" aria-label="Other years">
      <div className="fd-wrap">
        {older ? <Link to={`/history/${older}`}><small>Earlier</small>{older}</Link> : <span />}
        {newer ? <Link to={`/history/${newer}`}><small>Later</small>{newer}</Link> : <span />}
      </div>
    </nav>
  )
}
