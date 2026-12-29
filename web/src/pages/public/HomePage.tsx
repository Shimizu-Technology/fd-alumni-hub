import { useLayoutEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChampionsBoard } from '../../components/public/ChampionsBoard'
import { ClassFinder } from '../../components/public/ClassFinder'
import { FinalBoard } from '../../components/public/FinalBoard'
import { GameDays } from '../../components/public/Games'
import { HomeHero } from '../../components/public/HomeHero'
import { HostBand, MeterBand } from '../../components/public/HostSections'
import { Band, More, StaleNote } from '../../components/public/kit'
import { JustClosed, PayButton, type PayCheck } from '../../components/public/PayButton'
import { PhotoWall } from '../../components/public/PhotoWall'
import { PollCard } from '../../components/public/PollCard'
import { Scoreboard } from '../../components/public/Scoreboard'
import { StoryList } from '../../components/public/Stories'
import { DateBoard, DateBoardOff } from '../../components/public/DateBoard'
import { AlertNotices } from '../../components/PublicLayout'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { mergeChampionRecords, recordTag, shortClass, tidyScore } from '../../lib/classLegacy'
import { formatGuamDate, guamDayLabel } from '../../lib/datetime'
import { DEFAULT_GAME_VENUE, isTentativeDateText, longTournamentWindow } from '../../lib/games'
import { graduationYearFor } from '../../lib/history'
import { readIsCurrent, readIsStale, useAskAgain, useAsync, useRefresh } from '../../lib/hooks'
import { campaignOpen, eventSale, givingHref, givingUnchecked, ownTournament } from '../../lib/openNow'
import { pressStories } from '../../lib/articles'
import { eventTitle } from '../../lib/fundraisers'
import { classTeamPhoto, isHomeTagged, isRealPhoto, photoCredit, photoNotes } from '../../lib/photos'
import type { SiteMode } from '../../lib/siteMode'
import type { Game, PredictionPoll, PublicCampaignEvent, Tournament, TournamentChampion } from '../../lib/types'
import { fundraiserOver, rememberedMode, rememberMode, tournamentPhase } from '../../lib/season'
import { safeHttpsHref } from '../../lib/urls'
import { readOrCreateVoterToken } from '../../lib/voter'

const liveRefreshIntervalMs = 15_000
const offSeasonRefreshIntervalMs = 120_000

export function HomePage() {
  const [voterToken] = useState(readOrCreateVoterToken)
  const [pollOverrides, setPollOverrides] = useState<Record<string, PredictionPoll>>({})
  const [voteError, setVoteError] = useState('')
  const { siteMode: layoutMode, serverDown, acceptSiteMode, setHomeAlertsInline } = useSiteMode()
  const page = useAsync(() => api.publicHome(voterToken), [voterToken])
  const { data, loading, error, reload } = page
  const { check, closed } = useAskAgain(page)

  useLayoutEffect(() => {
    setPollOverrides({})
    if (data) {
      acceptSiteMode(data)
      if (data.siteMode) rememberMode(data.siteMode.mode)
    }
  }, [data, acceptSiteMode])

  const siteMode = data?.siteMode || layoutMode
  const { mode, sections, hostCampaign } = siteMode
  const isLive = mode === 'tournament_live'
  const refreshIntervalMs = isLive ? liveRefreshIntervalMs : offSeasonRefreshIntervalMs

  useLayoutEffect(() => {
    setHomeAlertsInline(Boolean(data && isLive))
    return () => setHomeAlertsInline(false)
  }, [data, isLive, setHomeAlertsInline])

  // Until something loads, keep trying at the quick pace.
  useRefresh(page, data ? refreshIntervalMs : liveRefreshIntervalMs)

  const vote = async (poll: PredictionPoll, teamId: string) => {
    setVoteError('')
    try {
      const result = await api.publicVotePrediction(poll.id, { teamId, voterToken })
      setPollOverrides((current) => ({ ...current, [poll.id]: result.predictionPoll }))
    } catch (err) {
      setVoteError(err instanceof Error ? err.message : 'Your vote didn’t save. Try again.')
    }
  }

  const records = useMemo(() => mergeChampionRecords(data?.championRecords), [data?.championRecords])
  const mainTitles = useMemo(() => records.filter((record) => record.primary && record.status === 'completed'), [records])

  if (loading && !data) return <HomeLoading />

  const tournament = (mode === 'fundraising' ? data?.upcomingOrLiveTournament : null) || siteMode.tournament || data?.tournament || null
  const campaign = data?.hostYear?.campaign || null
  const hostClass = campaign?.hostClass || hostCampaign?.hostClass || null
  const hostYear = graduationYearFor(hostClass)
  // Payment links need a fresh answer from the server and a host year that is still open.
  const current = readIsCurrent(page, data)
  const selling = current && campaignOpen(campaign)
  const donate = givingHref(campaign, { current })
  const give: PayCheck = () => check((fresh) => givingHref(fresh.hostYear?.campaign, { current: true }))
  const offer = openNow(selling ? data?.hostYear?.events || [] : [], donate)
  // The same event, or giving, has to still be open. Something else being open isn't what they tapped.
  const takeOffer: PayCheck = () => (offer?.eventId ? check((fresh) => {
    const event = fresh.hostYear?.events.find(({ id }) => id === offer.eventId)
    const sale = event && eventSale(event, campaignOpen(fresh.hostYear?.campaign))
    return sale?.buy ? sale.href : null
  }) : give())
  const over = mode === 'tournament_recap' || tournamentPhase(tournament) === 'after'
  const lastYear = Math.max(records[0]?.year || 0, (tournament?.year || new Date().getFullYear()) - 1)
  const games = nightGames(data?.liveGames || [], data?.todayGames || [])
  const alerts = data?.alerts?.filter((alert) => alert.active) || []
  const poll = featuredPoll((data?.predictionPolls || []).map((item) => pollOverrides[item.id] || item))
  const note = data?.gameDayNote || null
  const news = pressStories(data?.latestNews)
  const hostPath = campaign?.slug || hostCampaign?.slug ? `/host-year/${campaign?.slug || hostCampaign?.slug}` : '/host-year'
  const finder = <ClassFinder hostNote={tournament ? `${over ? 'Hosted' : 'Hosting'} in ${tournament.year}` : 'Host class'} championRecords={data?.championRecords} hostYear={hostYear} lastYear={lastYear} />
  const recapChampions = mode === 'tournament_recap'
    ? (data?.championRecords || []).filter((record) => record.championLabel && record.year === tournament?.year)
    : []

  return (
    <div key="home-content">
      {isLive ? (
        <>
          {alerts.length > 0 && <AlertNotices alerts={alerts} to="/today" />}
          <Scoreboard games={games} night={games[0] ? guamDayLabel(games[0].startTime) : null} />
        </>
      ) : mode === 'tournament_recap' ? (
        <RecapHero siteMode={siteMode} tournament={tournament} champion={recapChampions.find((record) => record.primary) || recapChampions[0]} imageUrl={safeHttpsHref(campaign?.heroImageUrl)} />
      ) : (
        <SeasonOpening siteMode={siteMode} tournament={tournament} failed={Boolean(error && !data)} open={offer} onOpen={takeOffer} justClosed={closed} hostName={hostClass?.displayName} hasFundraisers={Boolean(data?.hostYear?.events.some((event) => !fundraiserOver(event)))} dateNote={campaign?.countdownLabel || hostCampaign?.countdownLabel} imageUrl={safeHttpsHref(campaign?.heroImageUrl)} />
      )}

      {readIsStale(page, data) && <StaleNote onRetry={reload}>This page couldn’t refresh. You’re seeing the last copy.</StaleNote>}
      {error && !data && !serverDown && <StaleNote onRetry={reload}>The latest news and dates didn’t load.</StaleNote>}

      {sections.tonight && (note || poll) && (
        <Band tone="wall" title={isLive || !note?.date ? 'While you’re here' : `Game night, ${formatGuamDate(note.date, { month: 'long', year: undefined })}`}>
          <div className="night-grid">
            {note && <NightFacts note={note} />}
            {poll && <div>{voteError && <p className="form-problem" role="alert">{voteError}</p>}<PollCard poll={poll} onVote={vote} /></div>}
          </div>
        </Band>
      )}

      {mode === 'schedule_ready' && sections.schedule && (
        <Band tone="wall" title="First games" action={<More to="/schedule">See every game</More>}>
          {data?.schedulePreview?.length
            ? <GameDays games={data.schedulePreview} level={3} />
            : <p className="fd-lead">Open the schedule for dates, times and matchups.</p>}
        </Band>
      )}

      {recapChampions.length > 1 && (
        <Band tone="night" title={`${tournament?.year} champions`} action={<More to={`/history/${tournament?.year}`}>Scores, photos and stories</More>}>
          <div className="year-champions">{recapChampions.map((record) => <FinalBoard key={record.id} record={record} label={`${recordTag(record) || 'Tournament'} champions`} />)}</div>
        </Band>
      )}

      {finder}

      {sections.fundraisers && data?.hostYear && <HostBand current={selling} recap={over} hostClass={hostClass} title={data.hostYear.campaign.title} events={data.hostYear.events} to={hostPath} />}
      {sections.fundraisers && !data?.hostYear && hostCampaign && !isLive && (mode !== 'tournament_recap' || siteMode.recap.handoffBannerEnabled) && (
        <HostBand current={current && campaignOpen(hostCampaign, ownTournament(siteMode.tournament, hostCampaign.hostClass))} recap={over} hostClass={hostClass} title={hostCampaign.title} events={hostCampaign.nextEvent ? [hostCampaign.nextEvent] : []} to={hostPath} />
      )}
      {sections.fundraisers && campaign && <MeterBand meter={campaign.meter} donate={donate ? give : null} unchecked={givingUnchecked(campaign, { current })} instructions={null} fundraisersTo={data?.hostYear?.events.some((event) => !fundraiserOver(event)) ? hostPath : null} over={over} hostName={hostClass?.displayName} />}

      <Band tone="night" title="Who won it" action={<More to="/history">Champions back to {records[records.length - 1]?.year}</More>}>
        <ChampionsBoard records={mainTitles.slice(0, 6)} openYear={mode === 'tournament_recap' ? null : tournament?.year} />
      </Band>

      {sections.coverage && news.length > 0 && (
        <Band tone="wall" title="In the news" action={<More to="/news">All stories</More>}>
          <StoryList articles={news.slice(0, 4)} />
        </Band>
      )}

      <Band tone="wall" title={`Nights in ${DEFAULT_GAME_VENUE}`} action={<More to="/gallery">All photos and videos</More>}>
        <HomePhotos ready={Boolean(data)} />
      </Band>
    </div>
  )
}

/**
 * Five photos for the page. Organizers choose them by tagging gallery photos
 * `home`; with no tags, the picks in the photo notes show.
 */
function HomePhotos({ ready }: { ready: boolean }) {
  const { data } = useAsync(() => (ready ? api.publicMedia({ archive: true, limit: 200, mediaType: 'photo' }) : Promise.resolve(null)), [ready])
  const tagged = (data?.mediaAssets || []).filter((asset) => isHomeTagged(asset) && isRealPhoto(asset))
    .map((asset) => ({ url: asset.imageUrl!, caption: asset.caption || asset.title, credit: photoCredit(asset) }))
  return <PhotoWall photos={[...tagged, ...homePhotos.filter((photo) => !tagged.some(({ url }) => url === photo.url))].slice(0, 5)} label="photo" lead step={5} />
}

const homePhotos = photoNotes
  .filter((note) => note.pick && !note.dead)
  .sort((a, b) => (a.pick || 0) - (b.pick || 0))
  .map((note) => ({ url: note.url, caption: note.alt, credit: note.credit }))

const openingTitle = <>See you in The&nbsp;Jungle.</>

type OpenNow = { eventId: string | null; label: string; note: string | null }

/**
 * The one thing people can act on today, soonest first: a fundraiser anyone can
 * buy into, then online giving. Until then the page asks for nothing.
 */
export function openNow(events: PublicCampaignEvent[], donate: string | null): OpenNow | null {
  for (const event of events) {
    const sale = eventSale(event, true)
    if (sale?.buy) return { eventId: event.id, label: sale.label, note: event.title }
  }
  return donate ? { eventId: null, label: 'Give online', note: null } : null
}

function SeasonOpening({ siteMode, tournament, failed, open, onOpen, justClosed, hostName, hasFundraisers, dateNote, imageUrl }: { onOpen: PayCheck; justClosed: boolean; hasFundraisers: boolean; failed: boolean; siteMode: SiteMode; tournament: Tournament | null; open: OpenNow | null; hostName?: string; dateNote?: string | null; imageUrl: string | null }) {
  const { sections, mode } = siteMode
  const phase = tournamentPhase(tournament)
  const tentative = phase === 'before' && (isTentativeDateText(dateNote) || isTentativeDateText(tournament?.name))
  const scheduleOpen = mode === 'schedule_ready' && sections.schedule
  const days = tournament?.startDate ? Math.ceil((Date.parse(`${tournament.startDate}T00:00:00+10:00`) - Date.now()) / 86_400_000) : null
  const countdown = !tentative && days !== null && days > 0 ? `${days} ${days === 1 ? 'day' : 'days'} to tip-off` : null
  return (
    <HomeHero
      title={phase === 'after' ? `${tournament!.year} is in the books.` : openingTitle}
      kicker={tournament?.editionNumber ? `The ${ordinal(tournament.editionNumber)} FD Alumni Basketball Tournament` : 'The FD Alumni Basketball Tournament'}
      imageUrl={imageUrl}
      facts={(
        <>
          <DateBoard tournament={tournament} failed={failed} />
          {tournament?.startDate && tournament.endDate && (
            <p className="home-hero-note">
              {longTournamentWindow(tournament)}. {tentative ? 'Tentative until FDMSAA sets the final dates.' : countdown && `${countdown}.`}
            </p>
          )}
        </>
      )}
      actions={scheduleOpen ? (
        <>
          <Link className="fd-btn" to="/schedule">See the schedule</Link>
          {sections.tickets && <Link className="fd-btn fd-btn--line" to="/tickets">Tickets</Link>}
        </>
      ) : (
        <>
          <JustClosed show={justClosed} />
          {open?.note && <p className="home-hero-open">Open now: {eventTitle(open.note).name}</p>}
          {open && <PayButton check={onOpen}>{open.label}</PayButton>}
          <a className={open ? 'fd-btn fd-btn--line' : 'fd-btn'} href="#find-your-class">Find your class</a>
          {phase === 'after' ? <Link className="fd-btn fd-btn--line" to="/history">Past champions</Link> : !open && sections.fundraisers && <Link className="fd-btn fd-btn--line" to="/host-year">{hasFundraisers ? 'Fundraisers' : `Meet the ${hostName || 'host class'}`}</Link>}
        </>
      )}
    />
  )
}

function RecapHero({ siteMode, tournament, champion, imageUrl }: { siteMode: SiteMode; tournament: Tournament | null; champion?: TournamentChampion; imageUrl: string | null }) {
  const { recap, sections } = siteMode
  const year = tournament?.year
  const title = (sections.recap && recap.headline) || (champion ? `${shortClass(champion.championLabel)} won it.` : `${year || 'The'} tournament is in the books.`)
  const score = tidyScore(champion?.score)
  const team = winnersPhoto(champion, year)
  return (
    <HomeHero
      photo={team}
      title={title}
      kicker={champion
        ? `${sections.recap && recap.headline ? `${shortClass(champion.championLabel)} won it` : `${year} champions`}${score ? `, ${score}` : ''}${champion.runnerUpLabel ? ` over ${shortClass(champion.runnerUpLabel)}` : ''}`
        : `The ${year || ''} FD Alumni Basketball Tournament`}
      facts={sections.recap && recap.summary ? <p className="home-hero-summary">{recap.summary}</p> : undefined}
      imageUrl={imageUrl}
      actions={(
        <>
          <Link className="fd-btn" to={year ? `/history/${year}` : '/history'}>{year ? `See the ${year} tournament` : 'See the history'}</Link>
          <a className="fd-link" href="#find-your-class">Find your class</a>
        </>
      )}
    />
  )
}

/** The winners open the page after the final: this year's picture of them, or the newest one on file, which says its own year. */
function winnersPhoto(champion?: TournamentChampion, year?: number) {
  const photos = (champion?.championComponents || []).flatMap((key) => classTeamPhoto(key) || []).filter((note) => (note.w || 0) >= 1200)
  const photo = photos.find((note) => note.year === year) || photos.sort((a, b) => (b.year || 0) - (a.year || 0))[0]
  return photo ? { url: photo.url, credit: [photo.alt, photo.credit].filter(Boolean).join('. ') } : null
}

function NightFacts({ note }: { note: { hostClass: string | null; foodMenu: string | null; announcement: string | null; sponsorShoutout: string | null; hostSpotlight?: { hostClassLabel?: string }; menuItems?: { name: string; price?: string; available?: boolean }[] } }) {
  const host = note.hostSpotlight?.hostClassLabel || note.hostClass
  const food = (note.menuItems || []).filter((item) => item.available !== false).slice(0, 3)
  const rows = [
    ['Tonight’s host', host],
    ['Food', food.length ? food.map((item) => [item.name, item.price].filter(Boolean).join(', ')).join('; ') : note.foodMenu],
    ['Good to know', note.announcement],
    ['Thanks to', note.sponsorShoutout],
  ].filter(([, value]) => value)
  if (!rows.length) return null
  return (
    <div>
      <dl className="fact-list">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <More to="/today">Full menu and night guide</More>
    </div>
  )
}

/** The opening with its lights off: same photo, headline and height, so nothing moves when the season arrives. */
function HomeLoading() {
  const season = rememberedMode()
  const plain = season === 'tournament_live' || season === 'tournament_recap'
  return (
    <div role="status" aria-busy="true" aria-label="Loading season updates">
      {plain ? <div className="home-hero home-hero--wait" /> : (
        <HomeHero
          title={openingTitle}
          kicker="The FD Alumni Basketball Tournament"
          facts={<><DateBoardOff /><p className="home-hero-note is-waiting" aria-hidden="true">&nbsp;</p></>}
          actions={<><a className="fd-btn" href="#find-your-class">Find your class</a><span className="fd-btn fd-btn--line is-blank" aria-hidden="true">Fundraisers</span></>}
        />
      )}
      <div className="home-wait" />
    </div>
  )
}

function featuredPoll(polls: PredictionPoll[]) {
  return polls.find((poll) => poll.open && poll.pollType === 'game') || polls.find((poll) => poll.open) || polls[0] || null
}

function nightGames(live: Game[], today: Game[]) {
  const seen = new Set<string>()
  return [...live, ...today].filter((game) => !seen.has(game.id) && seen.add(game.id))
}

export function ordinal(value: number) {
  const tens = value % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[value % 10] || 'th'
  return `${value}${suffix}`
}
