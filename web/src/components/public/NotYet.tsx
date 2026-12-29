import type { ReactNode } from 'react'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { tournamentPhase } from '../../lib/season'
import { formatTournamentWindow, isTentativeDateText } from '../../lib/games'
import { pagePhoto, type PagePhoto } from '../../lib/photos'
import { staticChampionRecords } from '../../lib/staticChampions'
import { Band, More } from './kit'
import { Photo } from './Photo'

const lastPlayed = Math.max(...staticChampionRecords().filter((record) => record.status === 'completed').map((record) => record.year))

/**
 * Before the schedule is out, tournament pages say when the tournament is
 * planned and offer the last one to look through. Once it is over, that is this one.
 */
export function NotYet({ title, children, photo, where }: { title: string; children: ReactNode; photo: PagePhoto; where?: string }) {
  const { siteMode } = useSiteMode()
  const { tournament, hostCampaign, sections } = siteMode
  const over = siteMode.mode === 'tournament_recap' || tournamentPhase(tournament) === 'after'
  const tentative = !over && (isTentativeDateText(hostCampaign?.countdownLabel) || isTentativeDateText(tournament?.name))
  const lastYear = !tournament ? lastPlayed : over ? tournament.year : Math.min(lastPlayed, tournament.year - 1)
  const picture = pagePhoto(photo)
  return (
    <Band tone="wall">
      <div className="not-yet">
        <div>
          <h2 className="fd-h2">{title}</h2>
          <p className="fd-lead">{children}</p>
          {tournament && (
            <dl className="fact-list">
              <div><dt>Dates</dt><dd>{formatTournamentWindow(tournament)}{tentative && <small>Tentative. FDMSAA sets the final dates.</small>}</dd></div>
              {(tournament.hostClassLabel || hostCampaign?.hostClass) && <div><dt>Hosts</dt><dd>{hostCampaign?.hostClass?.displayName || tournament.hostClassLabel}</dd></div>}
              {where && <div><dt>Where</dt><dd>{where}</dd></div>}
            </dl>
          )}
          <div className="fd-actions">
            <More to={`/history/${lastYear}`}>Look back at {lastYear}</More>
            {sections.fundraisers && <More to="/host-year">Fundraisers</More>}
          </div>
        </div>
        {picture && <Photo url={picture.url} ratio="4 / 3" sizes="(min-width: 900px) 46vw, 92vw" credit={picture.credit} />}
      </div>
    </Band>
  )
}
