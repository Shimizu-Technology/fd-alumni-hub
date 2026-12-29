import { useState } from 'react'
import { Link } from 'react-router-dom'
import { GameDays, groupByDay } from '../../components/public/Games'
import { Band, DayPicker, Empty, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { NotYet } from '../../components/public/NotYet'
import { payCheck, PayLinks, usePayRefresh } from '../../components/public/PayLinks'
import { SelectField } from '../../components/public/SelectField'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { guamDayLabel } from '../../lib/datetime'
import { offersTickets, teamName } from '../../lib/gameView'
import { useAsync } from '../../lib/hooks'
import { numericSearchParam } from '../../lib/urls'

export function SchedulePage() {
  const { siteMode, siteModeResolved } = useSiteMode()
  const [year] = useState(() => numericSearchParam('year'))
  const [division, setDivision] = useState('')
  const [phase, setPhase] = useState('')
  const [teamId, setTeamId] = useState(() => new URLSearchParams(window.location.search).get('teamId') || '')
  const queryKey = JSON.stringify({ year, division, phase, teamId })
  const page = useAsync(async () => ({ queryKey, payload: await api.publicSchedule({ year, division, phase, teamId }) }), [queryKey])
  const { data: raw, loading, error, reload } = page
  const data = raw?.queryKey === queryKey ? raw.payload : null
  const options = raw?.payload || null
  const games = data?.games || []
  usePayRefresh(page, offersTickets(games, data?.tournament))
  const days = groupByDay(games)
  const todayLabel = guamDayLabel(new Date().toISOString())
  // On a phone the filters fold away so the games come first. A shared team link opens them.
  const [filtering, setFiltering] = useState(() => Boolean(teamId))
  const [picked, setPicked] = useState<string | null>(null)
  const offSeason = !(error && !data) && (
    (!year && siteModeResolved && siteMode.mode === 'fundraising' && !siteMode.schedulePublished && games.length === 0)
    || Boolean(data && !data.tournament && games.length === 0)
  )
  const filtered = Boolean(teamId || division || phase)
  const canFilter = Boolean(options && (options.teams.length > 0 || options.divisions.length > 0))
  // One day at a time, starting tonight or on the next game day. A filter shows every day it matches.
  const next = games.find((game) => Date.parse(game.startTime) >= Date.now())
  const opening = days.some(([day]) => day === todayLabel) ? todayLabel : next ? guamDayLabel(next.startTime) : days[days.length - 1]?.[0]
  const day = filtered || days.length < 2 ? everyDay : days.some(([option]) => option === picked) || picked === everyDay ? picked! : opening
  const clear = () => { setTeamId(''); setDivision(''); setPhase('') }

  return (
    <PayLinks check={payCheck(page, data)}>
      <PageTop
        title={options?.tournament ? `${options.tournament.year} schedule` : 'Schedule'}
        lead={offSeason ? undefined : 'All times are Guam time.'}
        actions={offSeason || !options ? undefined : (
          siteMode.sections.bracket && <More to={year ? `/bracket?year=${year}` : '/bracket'}>Playoff bracket</More>
        )}
      />
      {offSeason ? (
        <NotYet title="No games yet" photo="schedule">Every game, with its time and matchup, goes up here when the schedule is published.</NotYet>
      ) : (
        <Band tone="wall" className="page-body">
          {error && data && <StaleNote onRetry={reload}>The schedule couldn’t refresh. These are the last games we loaded.</StaleNote>}
          {canFilter && (
            <button type="button" className="fd-btn fd-btn--line filters-toggle" aria-expanded={filtering} aria-controls="schedule-filters" onClick={() => setFiltering((shown) => !shown)}>{filtering ? 'Hide filters' : 'Filter by team or round'}</button>
          )}
          {options && canFilter && (
            <div id="schedule-filters" className={filtering ? 'fd-fields' : 'fd-fields fd-fields--folded'}>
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
              {days.length > 1 && !filtered && (
                <DayPicker label="Day" value={day} onChange={setPicked}
                  options={[{ value: everyDay, label: 'Every day' }, ...days.map(([option]) => ({ value: option, label: option === todayLabel ? 'Today' : shortDay(option), name: option }))]} />
              )}
              <GameDays games={day === everyDay ? games : games.filter((game) => guamDayLabel(game.startTime) === day)} aside={(shown) => (shown === todayLabel && siteMode.sections.tonight ? <Link className="fd-link" to="/today">Tonight’s guide</Link> : null)} />
            </>
          )}
        </Band>
      )}
    </PayLinks>
  )
}

const everyDay = 'every'

/** "Friday, June 25, 2027" on a small button: "Fri, Jun 25". */
function shortDay(day: string) {
  const [weekday, monthDay] = day.split(', ')
  return monthDay ? `${weekday.slice(0, 3)}, ${monthDay.replace(/^(\w{3})\w*/, '$1')}` : day
}

function phaseLabel(phase: string) {
  return { pool: 'Pool play', playoff: 'Playoffs', fatherson: 'Father & Son', exhibition: 'Exhibition' }[phase] || phase.charAt(0).toUpperCase() + phase.slice(1)
}
