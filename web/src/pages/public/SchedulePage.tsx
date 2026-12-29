import { useState } from 'react'
import { Link } from 'react-router-dom'
import { dayId, GameDays, groupByDay } from '../../components/public/Games'
import { Band, Empty, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { NotYet } from '../../components/public/NotYet'
import { SelectField } from '../../components/public/SelectField'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { guamDayLabel } from '../../lib/datetime'
import { teamName } from '../../lib/gameView'
import { useAsync } from '../../lib/hooks'
import { numericSearchParam } from '../../lib/urls'

export function SchedulePage() {
  const { siteMode, siteModeResolved } = useSiteMode()
  const [year] = useState(() => numericSearchParam('year'))
  const [division, setDivision] = useState('')
  const [phase, setPhase] = useState('')
  const [teamId, setTeamId] = useState(() => new URLSearchParams(window.location.search).get('teamId') || '')
  const queryKey = JSON.stringify({ year, division, phase, teamId })
  const { data: raw, loading, error, reload } = useAsync(async () => ({ queryKey, payload: await api.publicSchedule({ year, division, phase, teamId }) }), [queryKey])
  const data = raw?.queryKey === queryKey ? raw.payload : null
  const options = raw?.payload || null
  const games = data?.games || []
  const days = groupByDay(games)
  const todayLabel = guamDayLabel(new Date().toISOString())
  const today = days.find(([day]) => day === todayLabel)
  const offSeason = !(error && !data) && (
    (!year && siteModeResolved && siteMode.mode === 'fundraising' && !siteMode.schedulePublished && games.length === 0)
    || Boolean(data && !data.tournament && games.length === 0)
  )
  const filtered = Boolean(teamId || division || phase)
  const clear = () => { setTeamId(''); setDivision(''); setPhase('') }

  return (
    <>
      <PageTop
        title={options?.tournament ? `${options.tournament.year} schedule` : 'Schedule'}
        lead={offSeason ? undefined : 'All times are Guam time.'}
        actions={offSeason || !options ? undefined : (
          <>
            {today && <a className="fd-btn" href={`#${dayId(todayLabel)}`}>Jump to today</a>}
            {siteMode.sections.bracket && <More to={year ? `/bracket?year=${year}` : '/bracket'}>Playoff bracket</More>}
          </>
        )}
      />
      {offSeason ? (
        <NotYet title="No games yet" photo={2}>Every game, with its time and matchup, goes up here when the schedule is published.</NotYet>
      ) : (
        <Band tone="wall" className="page-body">
          {error && data && <StaleNote onRetry={reload}>The schedule couldn’t refresh. These are the last games we loaded.</StaleNote>}
          {options && (options.teams.length > 0 || options.divisions.length > 0) && (
            <div className="fd-fields">
              <SelectField label="Team" value={teamId} onChange={setTeamId} all="All teams" options={options.teams.map((team) => ({ value: team.id, label: teamName(team) }))} />
              <SelectField label="Division" value={division} onChange={setDivision} all="All divisions" options={options.divisions.map((name) => ({ value: name, label: name }))} />
              {options.phases.length > 1 && <SelectField label="Round" value={phase} onChange={setPhase} all="All rounds" options={options.phases.map((name) => ({ value: name, label: phaseLabel(name) }))} />}
              {filtered && <button type="button" className="fd-link" onClick={clear}>Clear</button>}
            </div>
          )}
          {error && !data ? (
            <Trouble title="The schedule didn’t load" onRetry={reload} action={<More to="/history">Past tournaments</More>} />
          ) : loading && !data ? (
            <Loading label="Loading the schedule" />
          ) : days.length === 0 ? (
            <Empty title={filtered ? 'No games match' : 'No games yet'} action={filtered ? <button type="button" className="fd-btn" onClick={clear}>Show every game</button> : undefined}>
              {filtered ? 'Try another team, division or round.' : 'Games show up here as organizers add them.'}
            </Empty>
          ) : (
            <>
              {days.length > 1 && (
                <nav className="day-jump" aria-label="Jump to a day">
                  {days.map(([day]) => <a key={day} href={`#${dayId(day)}`} aria-current={day === todayLabel ? 'date' : undefined}>{shortDay(day)}</a>)}
                </nav>
              )}
              <GameDays games={games} aside={(day) => (day === todayLabel && siteMode.sections.tonight ? <Link className="fd-link" to="/today">Tonight’s guide</Link> : null)} />
            </>
          )}
        </Band>
      )}
    </>
  )
}

/** "Friday, June 25, 2027" as "Fri 25 Jun" would say it out loud: "Jun 25". */
function shortDay(day: string) {
  const [, monthDay = day] = day.split(', ')
  return monthDay.replace(/^(\w{3})\w*/, '$1')
}

function phaseLabel(phase: string) {
  return { pool: 'Pool play', playoff: 'Playoffs', fatherson: 'Father & Son', exhibition: 'Exhibition' }[phase] || phase.charAt(0).toUpperCase() + phase.slice(1)
}
