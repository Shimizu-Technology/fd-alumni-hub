import { Link } from 'react-router-dom'
import { Band, Loading, More, PageTop, Trouble } from '../../components/public/kit'
import { Photo } from '../../components/public/Photo'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { givingHref, givingUnchecked, ownTournament } from '../../lib/openNow'
import { pagePhoto } from '../../lib/photos'
import { tournamentPhase } from '../../lib/season'
import { groupSponsorsByTier, SPONSOR_TIER_OPTIONS } from '../../lib/sponsors'
import type { Sponsor } from '../../lib/types'
import { safeHttpsHref } from '../../lib/urls'

const rim = pagePhoto('sponsors')

export function SponsorsPage() {
  const { siteMode, siteModeStale, siteModeResolved } = useSiteMode()
  const { data, loading, error, reload } = useAsync(() => api.publicSponsors(), [])
  const sponsors = data?.sponsors || []
  const year = data?.tournament?.year || siteMode.tournament?.year
  // Sponsoring opens with online giving. Until there's a link, the page doesn't ask.
  const season = { current: !siteModeStale, tournament: ownTournament(siteMode.tournament, siteMode.hostCampaign?.hostClass) }
  const open = Boolean(givingHref(siteMode.hostCampaign, season))
  // When we can't tell, say that. "Isn't open" would be a guess.
  const unchecked = siteModeResolved === false || givingUnchecked(siteMode.hostCampaign, season)
  const over = siteMode.mode === 'tournament_recap' || tournamentPhase(siteMode.tournament) === 'after'
  const comeAlong = siteMode.sections.fundraisers && !over
  const host = siteMode.hostCampaign?.hostClass?.displayName || data?.tournament?.hostClassLabel

  return (
    <>
      <PageTop title={sponsors.length ? 'Thank you to our sponsors' : open ? 'Sponsor the tournament' : 'Sponsors'} lead={sponsors.length ? `They’re behind the ${year ? `${year} ` : ''}tournament.` : open ? `Put your business behind ${year ? `the ${year} tournament` : 'the tournament'}.` : data ? `No sponsors are listed${year ? ` for ${year}` : ''} yet.` : undefined} />
      {loading && !data ? <Loading label="Loading sponsors" />
        : error && !data ? <Band tone="wall"><Trouble title="Sponsors didn’t load" onRetry={reload} /></Band>
        : sponsors.length > 0 && <Band tone="wall"><SponsorLogos sponsors={sponsors} /></Band>}
      {(data || error) && !open && (
        <Band tone="wall">
          <div className="not-yet">
            <div>
              <h2 className="fd-h2">{unchecked ? 'We couldn’t check if sponsoring is open' : 'Sponsoring isn’t open right now'}</h2>
              <p className="fd-lead">{comeAlong ? `You can still help the ${host || 'host class'} by coming to a fundraiser.` : unchecked ? 'Try again in a minute.' : 'This page will say so when it opens.'}</p>
              {comeAlong && <div className="fd-actions"><Link className="fd-btn" to="/host-year">See the fundraisers</Link></div>}
            </div>
            {rim && <Photo url={rim.url} ratio="4 / 3" sizes="(min-width: 900px) 46vw, 92vw" credit={rim.credit} />}
          </div>
        </Band>
      )}
      {(data || error) && open && (
        <Band tone="paint" title={sponsors.length ? 'Add your business' : 'How to sponsor'}>
          <div className="sponsor-ask">
            <p className="fd-lead">Talk to anyone in the {host || 'host class'}. {year ? `The ${year} packages` : 'Packages'} are being finalized, so ask what each level costs and includes.</p>
            <ul className="sponsor-levels" aria-label="Sponsor levels">{SPONSOR_TIER_OPTIONS.map(({ value, label }) => <li key={value}>{label.replace(' Sponsor', '')}</li>)}</ul>
            {siteMode.sections.fundraisers && <More to="/host-year">Other ways to help</More>}
          </div>
        </Band>
      )}
    </>
  )
}

export function SponsorLogos({ sponsors }: { sponsors: Sponsor[] }) {
  return (
    <div className="sponsor-tiers">
      {groupSponsorsByTier(sponsors).map((group) => (
        <section key={group.tier} aria-labelledby={`sponsor-tier-${group.tier}`}>
          <h3 id={`sponsor-tier-${group.tier}`} className="fd-h3">{group.label}</h3>
          <ul className={`sponsor-logos sponsor-logos--${group.tier}`}>
            {group.sponsors.map((sponsor) => {
              const href = safeHttpsHref(sponsor.targetUrl)
              const logo = safeHttpsHref(sponsor.logoUrl)
              const body = <>{logo ? <span className="sponsor-logo"><img src={logo} alt="" loading="lazy" /></span> : null}<strong>{sponsor.name}</strong>{sponsor.description && <span>{sponsor.description}</span>}</>
              return <li key={sponsor.id}>{href ? <a href={href} target="_blank" rel="noreferrer">{body}</a> : <div>{body}</div>}</li>
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
