import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { StatLeaders } from './StatLeaders'
import { Band, Chips, Empty, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { Led } from '../../components/public/Led'
import { NotYet } from '../../components/public/NotYet'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { teamName } from '../../lib/gameView'
import { useAsync } from '../../lib/hooks'
import type { DivisionStandingsGroup, Standing } from '../../lib/types'
import { numericSearchParam } from '../../lib/urls'

export function StandingsPage() {
  const { siteMode, siteModeResolved } = useSiteMode()
  const [year] = useState(() => numericSearchParam('year'))
  const [teamId, setTeamId] = useState(() => new URLSearchParams(window.location.search).get('teamId') || '')
  const [division, setDivision] = useState('')
  const queryKey = JSON.stringify({ year, division })
  const { data: raw, loading, error, reload } = useAsync(async () => ({ queryKey, payload: await api.publicStandings({ year, division }) }), [queryKey])
  const data = raw?.queryKey === queryKey ? raw.payload : null
  const options = raw?.payload || null

  const groups = useMemo<DivisionStandingsGroup[]>(() => (data?.divisionStandings || [])
    .map((group) => ({ ...group, standings: teamId ? group.standings.filter((standing) => standing.team.id === teamId) : group.standings }))
    .filter((group) => !teamId || group.standings.length > 0), [data?.divisionStandings, teamId])
  const flat = (data?.standings || []).filter((standing) => !teamId || standing.team.id === teamId)
  const scored = data?.scoreCoverage?.scoredPoolGames ?? data?.scoreCoverage?.scoredGames
  const total = data?.scoreCoverage?.totalPoolGames ?? data?.scoreCoverage?.totalGames
  const offSeason = !(error && !data) && (
    (!year && siteModeResolved && siteMode.mode === 'fundraising' && !siteMode.schedulePublished && (data?.standings?.length ?? 0) === 0)
    || Boolean(data && !data.tournament && !data.standings?.length && !data.divisionStandings?.length)
  )

  return (
    <>
      <PageTop title={options?.tournament ? `${options.tournament.year} standings` : 'Standings'} lead={offSeason ? undefined : poolProgress(scored, total)} />
      {offSeason ? (
        <NotYet title="No standings yet" photo="standings">Win and loss records show up here once pool play starts.</NotYet>
      ) : (
        <Band tone="wall" className="page-body">
          {error && data && <StaleNote onRetry={reload}>Standings couldn’t refresh. These are the last ones we have.</StaleNote>}
          {options && options.divisions?.length > 1 && (
            <Chips label="Division" value={division} onChange={(next) => { setDivision(next); setTeamId('') }}
              options={[{ value: '', label: 'All' }, ...options.divisions.map((name) => ({ value: name, label: name }))]} />
          )}
          {teamId && <p className="filter-note">Showing one team. <button type="button" className="fd-link" onClick={() => setTeamId('')}>Show every team</button></p>}
          {error && !data ? (
            <Trouble title="Standings didn’t load" onRetry={reload} action={<More to="/history">Past tournaments</More>} />
          ) : loading && !data ? (
            <Loading label="Loading standings" />
          ) : !data?.standings?.length ? (
            <Empty title="No results yet">Records fill in as pool games go final.</Empty>
          ) : groups.length ? (
            <div className="standings-groups">
              {groups.map((group) => (
                <section key={group.division.id}>
                  <h2 className="fd-h3">{group.division.name}</h2>
                  {group.standings.length ? <StandingsTable standings={group.standings} label={`${group.division.name} standings`} /> : <p>No results in this division yet.</p>}
                </section>
              ))}
            </div>
          ) : flat.length ? <StandingsTable standings={flat} label="Standings" /> : <Empty title="No standings match">Try another division.</Empty>}
        </Band>
      )}
      {data?.tournament?.enablePlayerStats && !offSeason && <StatLeaders tournamentId={data.tournament.id} division={division} />}
    </>
  )
}

/** "12 of 40 pool games are final." Nothing when the server didn't say. */
export function poolProgress(scored?: number | null, total?: number | null) {
  return Number.isFinite(scored) && total ? `${scored} of ${total} pool games are final.` : undefined
}

export function StandingsTable({ standings, label, limit }: { standings: Standing[]; label: string; limit?: number }) {
  const [all, setAll] = useState(false)
  const shown = limit && !all ? standings.slice(0, limit) : standings
  return (
    <>
      <div className="standings-board fd-band--night">
      <table className="standings" aria-label={label}>
        <thead><tr><th scope="col"><span className="sr-only">Rank</span></th><th scope="col">Team</th><th scope="col">W</th><th scope="col">L</th><th scope="col"><abbr title="Points scored minus points allowed">+/−</abbr></th></tr></thead>
        <tbody>
          {shown.map((standing, index) => (
            <tr key={standing.id}>
              <td>{standing.rank || index + 1}</td>
              <th scope="row"><Link to={`/teams/${standing.team.id}`}>{teamName(standing.team)}</Link></th>
              <td><Led tone="amber">{standing.wins}</Led></td>
              <td><Led>{standing.losses}</Led></td>
              <td>{standing.pointDifferential > 0 ? `+${standing.pointDifferential}` : String(standing.pointDifferential).replace('-', '−')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {limit && standings.length > limit && !all && <p className="fd-more"><button type="button" className="fd-link" onClick={() => setAll(true)}>Show all {standings.length} teams</button></p>}
    </>
  )
}
