import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Band, Chips, Loading, Trouble } from '../../components/public/kit'
import { api } from '../../lib/api'
import type { LeaderMetric, LeaderScope } from '../../lib/boxScores'
import { useAsync } from '../../lib/hooks'

const metrics: { value: LeaderMetric; label: string }[] = [
  { value: 'points', label: 'Points' }, { value: 'rebounds', label: 'Rebounds' }, { value: 'assists', label: 'Assists' },
  { value: 'steals', label: 'Steals' }, { value: 'blocks', label: 'Blocks' }, { value: 'three_pointers_made', label: 'Threes' },
]

export function StatLeaders({ tournamentId, division }: { tournamentId: string; division: string }) {
  const [metric, setMetric] = useState<LeaderMetric>('points')
  const [scope, setScope] = useState<LeaderScope>()
  const { data, loading, error, reload } = useAsync(async () => ({
    metric, scope, payload: await api.publicStatLeaders({ tournamentId, division, metric, scope }),
  }), [tournamentId, division, metric, scope])

  if (!error && (!data?.payload.enabled || !data.payload.gamesWithBoxScores)) return null
  const current = data?.metric === metric && data?.scope === scope ? data?.payload : null
  const mixed = data && data.payload.fullBoxScoreGames > 0 && data.payload.fullBoxScoreGames < data.payload.gamesWithBoxScores

  return (
    <Band tone="night" title="Stat leaders" lead={current?.isPartialCoverage ? current.coverageLabel : undefined}>
      <Chips label="Stat" value={metric} onChange={setMetric} options={metrics} />
      {mixed && (
        <label className="fd-field">
          <span>Count</span>
          <select value={scope ?? data.payload.scope} onChange={(event) => setScope(event.target.value as LeaderScope)}>
            <option value="official">Full box scores only</option>
            <option value="all">All published box scores</option>
          </select>
        </label>
      )}
      {error ? <Trouble title="Stat leaders didn’t load" onRetry={reload} />
        : loading || !current ? <Loading label="Loading stat leaders" />
        : current.leaders.length ? (
          <table className="standings leaders" aria-label={`${metrics.find(({ value }) => value === metric)?.label} leaders`}>
            <thead><tr><th scope="col"><span className="sr-only">Rank</span></th><th scope="col">Player</th><th scope="col"><abbr title="Games recorded">G</abbr></th><th scope="col">Total</th><th scope="col"><abbr title="Per game">Avg</abbr></th></tr></thead>
            <tbody>{current.leaders.map((line) => (
              <tr key={line.rosterEntryId}>
                <td>{line.rank}</td>
                <th scope="row">{line.playerName}{line.jerseyNumber && ` #${line.jerseyNumber}`}<small><Link to={`/teams/${line.teamId}`}>{line.teamName}</Link>{line.division && `, ${line.division}`}</small></th>
                <td>{line.gamesRecorded}</td><td>{line.total}</td><td>{line.average}</td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="fd-lead">No one has a recorded line for this stat yet.</p>}
    </Band>
  )
}
