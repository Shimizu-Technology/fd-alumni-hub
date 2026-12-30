import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EventRows } from '../../components/public/EventRows'
import { GameRow } from '../../components/public/Games'
import { Band, DayPicker, Empty, Loading, More, PageTop, Prose, StaleNote, Trouble } from '../../components/public/kit'
import { NotYet } from '../../components/public/NotYet'
import { Photo } from '../../components/public/Photo'
import { PhotoWall } from '../../components/public/PhotoWall'
import { PollCard } from '../../components/public/PollCard'
import { AlertNotices } from '../../components/PublicLayout'
import { PayLinks, usePayLinks } from '../../components/public/PayLinks'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { formatGuamDate, formatGuamTime, toLocalDateTimeInputValue } from '../../lib/datetime'
import { gameView } from '../../lib/gameView'
import { readIsStale, useAsync } from '../../lib/hooks'
import { seasonOver } from '../../lib/payRule'
import type { PredictionPoll, TonightPayload } from '../../lib/types'
import { safeHttpsHref, safePublicImageHref } from '../../lib/urls'
import { readOrCreateVoterToken } from '../../lib/voter'

const todayRefreshIntervalMs = 10_000

export function TodayPage() {
  const { siteMode, siteModeResolved, alerts: layoutAlerts } = useSiteMode()
  const [search, setSearch] = useSearchParams()
  const date = search.get('date') || ''
  const year = search.get('year')
  const tournamentId = search.get('tournamentId')
  const changeDate = (next: string) => setSearch((current) => {
    const params = new URLSearchParams(current)
    if (next) params.set('date', next)
    else params.delete('date')
    return params
  })
  const [voterToken] = useState(readOrCreateVoterToken)
  const [pollOverrides, setPollOverrides] = useState<Record<string, PredictionPoll>>({})
  const [voteError, setVoteError] = useState('')
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))

  useEffect(() => {
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])
  const page = useAsync(async () => ({
    date, year, tournamentId,
    payload: await api.publicToday({ date, year: year ? Number(year) : null, tournamentId }, voterToken),
  }), [date, year, tournamentId, voterToken])
  const { data: result, error, loading, reload } = page
  const currentSeason = result?.year === year && result?.tournamentId === tournamentId ? result : null
  const data = currentSeason?.date === date ? currentSeason.payload : null
  const check = usePayLinks(page, result?.payload, { every: todayRefreshIntervalMs, season: data?.tournament })
  const today = toLocalDateTimeInputValue(new Date().toISOString()).slice(0, 10)
  const selectedDate = date || data?.date || today
  const tonight = selectedDate === today

  useEffect(() => {
    setPollOverrides({})
  }, [data])

  useEffect(() => {
    setVoteError('')
  }, [date, tournamentId, year])

  const polls = useMemo(() => (data?.predictionPolls || []).map((poll) => pollOverrides[poll.id] || poll), [data?.predictionPolls, pollOverrides])

  const vote = async (poll: PredictionPoll, teamId: string) => {
    setVoteError('')
    try {
      const saved = await api.publicVotePrediction(poll.id, { teamId, voterToken })
      setPollOverrides((current) => ({ ...current, [poll.id]: saved.predictionPoll }))
    } catch (err) {
      setVoteError(err instanceof Error ? err.message : 'Your vote didn’t save. Try again.')
    }
  }

  const hasExplicitOverride = Boolean(year || tournamentId)
  const isEmptyUnpublishedPayload = Boolean(
    data
    && !hasExplicitOverride
    && !siteMode.schedulePublished
    && !data.tournament
    && data.games.length === 0
    && (data.scheduledDates?.length ?? 0) === 0
    && !data.gameDayNote
    && data.predictionPolls.length === 0
    && (data.updates?.length ?? 0) === 0
    && (data.alerts?.length ?? 0) === 0,
  )
  const offSeason = !(error && !data) && (
    (
      !hasExplicitOverride
      && siteModeResolved
      && siteMode.mode === 'fundraising'
      && !siteMode.schedulePublished
      && (data?.games.length ?? 0) === 0
      && !data?.gameDayNote
      && (data?.predictionPolls.length ?? 0) === 0
    ) || isEmptyUnpublishedPayload
  )
  const dates = currentSeason?.payload.scheduledDates || []
  const finishedYear = siteMode.mode === 'tournament_recap' && !hasExplicitOverride ? siteMode.tournament?.year || null : null

  return (
    <PayLinks check={check}>
      <PageTop title={offSeason || tonight ? <>Tonight in The&nbsp;Jungle</> : formatGuamDate(selectedDate, { weekday: 'long', month: 'long', year: undefined })} lead={offSeason || !data?.date ? undefined : tonight ? `${formatGuamDate(data.date, { weekday: 'long' })}, Guam time` : 'All times are Guam time.'}>
        {!offSeason && (dates.length > 0 || selectedDate !== today) && (
          <div className="night-dates">
              <DayPicker label="Game nights (Guam time)" value={selectedDate} onChange={(next) => changeDate(next === today ? '' : next)}
                options={[...new Set([today, ...dates])].sort().map((night) => ({ value: night, label: night === today ? 'Today' : formatGuamDate(night, { weekday: 'short', year: undefined }) }))} />
          </div>
        )}
      </PageTop>
      {error && !data && !loading ? (
        <Band tone="wall"><Trouble title="Tonight’s guide didn’t load" onRetry={reload} action={<More to="/schedule">Schedule</More>} /></Band>
      ) : offSeason ? (
        <NotYet title="No games tonight" photo="today">On game nights this page has live scores, the food menu and fan votes.</NotYet>
      ) : !data ? (
        <Loading label="Loading tonight’s guide" />
      ) : (
        <>
          {!online && <p className="stale-note" role="status">You’re offline. Showing saved scores{data.lastUpdatedAt ? ` from ${formatGuamTime(data.lastUpdatedAt)}` : ''}.</p>}
          {online && (error || readIsStale(page, result?.payload)) && <StaleNote onRetry={reload}>Scores couldn’t refresh. These are the last ones we have.</StaleNote>}
          <TonightGuide data={{ ...data, predictionPolls: polls, alerts: data.alerts?.filter((alert) => !layoutAlerts.some((shown) => shown.id === alert.id)) }} onJump={changeDate} onVote={vote} voteError={voteError} finishedYear={finishedYear} tonight={tonight} />
          <Band tone="wall" tight>
            <label className="fd-field"><span>Look up another date</span><input type="date" value={selectedDate} onChange={(event) => changeDate(event.target.value)} /></label>
          </Band>
        </>
      )}
    </PayLinks>
  )
}

export function TonightGuide({ data, onJump, onVote, voteError, finishedYear = null, tonight = true }: {
  /** False when someone looks up another date, so nothing on it is called tonight. */
  tonight?: boolean
  /** The tournament is over, so a quiet night points back at it, not at a next game. */
  finishedYear?: number | null
  data: TonightPayload
  onJump?: (date: string) => void
  onVote?: (poll: PredictionPoll, teamId: string) => Promise<void>
  voteError?: string
}) {
  const note = data.gameDayNote
  const spotlight = note?.hostSpotlight
  const photo = safePublicImageHref(spotlight?.photoUrl)
  const photos = (note?.photos || []).flatMap((item) => {
    const url = safePublicImageHref(item.url)
    return url ? [{ url, caption: item.caption }] : []
  })
  const events = note?.specialEvents || []
  const linked = (data.linkedCampaignEvents || []).filter((event) => !events.some((custom) => custom.campaignEventId === event.id))
  const hostClass = spotlight?.hostClassLabel?.trim() || note?.hostClass?.trim()
  const hasSpotlight = Boolean(hostClass || spotlight?.headline?.trim() || spotlight?.body?.trim() || photo)
  const menu = note?.menuItems || []
  const hasMenu = Boolean(menu.length || note?.foodMenu?.trim())
  const updates = data.updates || []
  const hasUpdates = Boolean(updates.length || note?.announcement?.trim())
  const sponsors = data.sponsors || []
  const hasSponsors = Boolean(sponsors.length || note?.sponsorShoutout?.trim())
  // What is on the floor comes first, then what is next, then finished games.
  const order = { live: 0, off: 1, next: 1, final: 2, quiet: 2 }
  const games = [...data.games].sort((a, b) => order[gameView(a).tone] - order[gameView(b).tone])
  // Before opening night there is no "rest day" yet.
  const opening = data.nextScheduledDate && data.scheduledDates?.length && data.scheduledDates.every((day) => day >= data.nextScheduledDate!) ? data.nextScheduledDate : null
  const live = games.filter((game) => gameView(game).tone === 'live')
  const rest = games.filter((game) => !live.includes(game))

  return (
    <>
      {Boolean(data.alerts?.length) && <AlertNotices alerts={data.alerts!} />}
      {games.length > 0 && (
        <Band tone="wall" title={live.length ? undefined : 'Games'} className={live.length ? 'page-body page-body--live' : 'page-body'}>
          {live.length > 0 && <h2 className="sr-only">Games</h2>}
          {live.length > 0 && <div className="live-boards">{live.map((game) => <div key={game.id} className="game-board fd-band--night"><GameRow game={game} heading="h3" rosters big ticketUrl={data.fallbackTicketUrl || null} /></div>)}</div>}
          {rest.length > 0 && <div className="game-list game-list--grid">{rest.map((game) => <GameRow key={game.id} game={game} heading="h3" rosters ticketUrl={data.fallbackTicketUrl || null} />)}</div>}
        </Band>
      )}
      {/* Food, notes and sponsors can be up on a night without games. The page still says so first. */}
      {!data.games.length && (
        <Band tone="wall">
          <Empty title={opening ? `First games ${formatGuamDate(opening, { weekday: 'long', month: 'long', year: undefined })}` : finishedYear ? `The ${finishedYear} tournament is over` : data.isRestDay ? tonight ? 'Rest day. No games tonight.' : 'Rest day. No games.' : 'No games on this night'} action={finishedYear
            ? <Link className="fd-btn" to={`/history/${finishedYear}`}>See how it finished</Link>
            : data.nextScheduledDate && onJump
            ? <button type="button" className="fd-btn" onClick={() => onJump(data.nextScheduledDate!)}>{opening ? 'See opening night' : `Next game night: ${formatGuamDate(data.nextScheduledDate, { weekday: 'short', year: undefined })}`}</button>
            : <More to="/schedule">See the schedule</More>} />
        </Band>
      )}
      {(hasMenu || hasUpdates || events.length > 0) && (
        <Band tone="paint">
          <div className="night-grid">
            {hasMenu && (
              <section>
                <h2 className="fd-h3">Food and drinks</h2>
                {menu.length ? (
                  <ul className="menu-list">
                    {menu.map((item, index) => (
                      <li key={index} className={item.available === false ? 'is-out' : undefined}>
                        <strong>{item.name}</strong><span>{item.available === false ? 'Sold out' : item.price}</span>
                        {(item.category || item.notes) && <small>{[item.category, item.notes].filter(Boolean).join('. ')}</small>}
                      </li>
                    ))}
                  </ul>
                ) : <Prose>{note!.foodMenu!}</Prose>}
              </section>
            )}
            {events.length > 0 && (
              <section>
                <h2 className="fd-h3">{tonight ? 'Also tonight' : 'Also that night'}</h2>
                {events.map((event, index) => (
                  <article key={index} className="night-entry">
                    <h3>{event.campaignEventId ? <Link to={`/fundraisers/${encodeURIComponent(event.campaignEventId)}`}>{event.title}</Link> : event.title}</h3>
                    {event.timeLabel && <p>{event.timeLabel}</p>}
                    {event.description && <Prose>{event.description}</Prose>}
                  </article>
                ))}
              </section>
            )}
            {hasUpdates && (
              <section>
                <h2 className="fd-h3">Good to know</h2>
                {note?.announcement && <Prose>{note.announcement}</Prose>}
                {updates.map((update) => <article key={update.id} className="night-entry"><h3>{update.title}</h3><Prose>{update.body}</Prose></article>)}
              </section>
            )}
          </div>
        </Band>
      )}
      {data.predictionPolls.length > 0 && (
        <Band tone="wall" title="Who wins?">
          {voteError && <p className="form-problem" role="alert">{voteError}</p>}
          <div className="night-grid">{data.predictionPolls.map((poll) => <PollCard key={poll.id} poll={poll} onVote={onVote} />)}</div>
        </Band>
      )}
      {hasSpotlight && (
        <Band tone="floor">
          <div className={photo ? 'night-host night-host--photo' : 'night-host'}>
            {photo && <Photo url={photo} alt="" ratio="4 / 3" sizes="(min-width: 900px) 40vw, 92vw" />}
            <div>
              <h2 className="fd-h2">{hostClass ? `Hosted by ${hostClass}` : tonight ? 'Tonight’s hosts' : 'The hosts'}</h2>
              {spotlight?.headline && <h3 className="fd-h3">{spotlight.headline}</h3>}
              {spotlight?.body && <Prose>{spotlight.body}</Prose>}
            </div>
          </div>
        </Band>
      )}
      {photos.length > 0 && <Band tone="night" title={tonight ? 'Tonight’s photos and flyers' : 'Photos and flyers'}><PhotoWall photos={photos} label="photo or flyer" step={8} /></Band>}
      {linked.length > 0 && <Band tone="wall" title="Fundraisers"><EventRows events={linked} open={!seasonOver(data.tournament)} /></Band>}
      {hasSponsors && (
        <Band tone="paint" title="Thank you to our sponsors">
          {note?.sponsorShoutout && <Prose>{note.sponsorShoutout}</Prose>}
          {sponsors.length > 0 && <ul className="night-sponsors">{sponsors.map((sponsor) => {
            const href = safeHttpsHref(sponsor.targetUrl)
            return <li key={sponsor.id}>{href ? <a className="fd-link" href={href} target="_blank" rel="noreferrer">{sponsor.name}</a> : <strong>{sponsor.name}</strong>}</li>
          })}</ul>}
        </Band>
      )}
    </>
  )
}
