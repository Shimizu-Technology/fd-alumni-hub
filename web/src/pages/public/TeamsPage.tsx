import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Band, Chips, Empty, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { NotYet } from '../../components/public/NotYet'
import { api } from '../../lib/api'
import { sortedClassCohorts } from '../../lib/classes'
import { classDisplayLabel } from '../../lib/history'
import { teamName } from '../../lib/gameView'
import { useAsync } from '../../lib/hooks'
import type { Team } from '../../lib/types'

export function TeamsPage() {
  const [params] = useSearchParams()
  const [search, setSearch] = useState('')
  const [division, setDivision] = useState('')
  const tournamentId = params.get('tournamentId')
  const yearParam = params.get('year')
  const year = yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : null
  const { data, loading, error, reload } = useAsync(() => api.publicTeams({ tournamentId, year }), [tournamentId, year])
  const term = search.trim().toLowerCase()
  const teams = data?.teams.filter((team) => (!division || team.division === division)
    && [team.displayName, team.classYearLabel, ...team.classCohorts.map((cohort) => cohort.displayName)].some((label) => label?.toLowerCase().includes(term))) || []
  const groups = data ? [...data.divisions, ''].map((name) => ({ name, teams: teams.filter((team) => (team.division && data.divisions.includes(team.division) ? team.division : '') === name) })).filter((group) => group.teams.length) : []
  const waiting = Boolean(data) && !data!.schedulePublished

  return (
    <>
      <PageTop title={data?.tournament ? `${data.tournament.year} teams` : 'Teams'} lead={data?.schedulePublished && data.teams.length ? `${data.teams.length} ${data.teams.length === 1 ? 'team' : 'teams'}. Pick one for its games and roster.` : undefined} />
      {waiting ? (
        <NotYet title="No teams yet" photo="teams">Teams and rosters go up with the schedule.</NotYet>
      ) : (
        <Band tone="wall" className="page-body">
          {error && data && <StaleNote onRetry={reload}>Teams couldn’t refresh. This is the last list we loaded.</StaleNote>}
          {!data ? (error ? <Trouble title="Teams didn’t load" onRetry={reload} action={<More to="/history">Past tournaments</More>} /> : loading && <Loading label="Loading teams" />) : (
            <>
              {data.teams.length > 8 && <label className="fd-field"><span>Find a team</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Class year or name" /></label>}
              {data.divisions.length > 1 && <Chips label="Division" value={division} onChange={setDivision} options={[{ value: '', label: 'All' }, ...data.divisions.map((name) => ({ value: name, label: name }))]} />}
              {!groups.length && <Empty title={data.teams.length ? 'No team matches' : 'No teams yet'}>{data.teams.length ? 'Try a class year, like 2006.' : 'Teams show up here as organizers add them.'}</Empty>}
              {groups.map((group) => (
                <section key={group.name || 'other'} className="team-group">
                  {group.name && <h2 className="fd-h3">{group.name}</h2>}
                  <ul className="team-list">{group.teams.map((team) => <li key={team.id}><Link to={`/teams/${team.id}`}><strong>{teamName(team)}</strong>{classNames(team) && <span>{classNames(team)}</span>}</Link></li>)}</ul>
                </section>
              ))}
            </>
          )}
        </Band>
      )}
    </>
  )
}

/** Which classes play as this team, when its name doesn't already say so. */
function classNames(team: Team) {
  if (team.classCohorts.length === 1 && team.classCohorts[0].displayName.endsWith(teamName(team))) return null
  if (!team.classCohorts.length) return null
  return classDisplayLabel(sortedClassCohorts(team.classCohorts).map((cohort) => cohort.key).join('/'))
}
