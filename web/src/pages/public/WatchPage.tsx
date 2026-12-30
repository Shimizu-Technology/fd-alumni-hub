import { GameDays } from '../../components/public/Games'
import { Band, Loading, More, Out, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { payCheck, PayLinks, usePayRefresh } from '../../components/public/PayLinks'
import { VideoCards } from '../../components/public/Videos'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { gameView, offersTickets } from '../../lib/gameView'
import { useAsync } from '../../lib/hooks'
import { externalHref, safeHttpsHref } from '../../lib/urls'

export function WatchPage() {
  const { siteMode } = useSiteMode()
  const page = useAsync(() => api.publicSchedule({ phase: '' }), [])
  const { data, loading, error, reload } = page
  const { data: media } = useAsync(() => api.publicMedia({ archive: true, limit: 200, mediaType: 'video' }), [])
  const streams = (data?.games || []).filter((game) => safeHttpsHref(game.streamUrl))
  const ahead = streams.filter((game) => ['live', 'next', 'off'].includes(gameView(game).tone))
  usePayRefresh(page, offersTickets(ahead, data?.tournament))
  const replays = streams.filter((game) => !ahead.includes(game)).reverse()
  const videos = media?.mediaAssets || []
  const clutch = externalHref(import.meta.env.VITE_CLUTCH_URL || 'https://www.clutchguam.com')
  const open = siteMode.schedulePublished

  return (
    <PayLinks check={payCheck(page, data)}>
      <PageTop title="Watch" lead={open ? 'Live games stream on Clutch Guam.' : 'When games start, live links go up here.'} actions={clutch && <Out className="fd-btn" href={clutch}>Open Clutch Guam</Out>} />
      {(open || streams.length > 0 || Boolean(error)) && (
        <Band tone="wall" title={ahead.length ? 'Live and next' : undefined}>
          {error && data && <StaleNote onRetry={reload}>Stream links couldn’t refresh.</StaleNote>}
          {error && !data ? <Trouble title="Stream links didn’t load" onRetry={reload}>You can still open Clutch Guam above.</Trouble>
            : loading && !data ? <Loading label="Loading stream links" />
            : ahead.length ? <GameDays games={ahead} level={3} />
            : <p className="fd-lead">No stream links are up yet. They go up closer to tip-off. <More to="/schedule">See the schedule</More></p>}
        </Band>
      )}
      {replays.length > 0 && <Band tone="paint" title="Replays"><GameDays games={replays} level={3} /></Band>}
      {videos.length > 0 && <Band tone="night" title="From past years"><VideoCards videos={videos} /></Band>}
    </PayLinks>
  )
}
