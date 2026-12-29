import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GameRow } from '../../components/public/Games'
import { Band, Chips, Empty, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { NotYet } from '../../components/public/NotYet'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { gameView } from '../../lib/gameView'
import { useAsync } from '../../lib/hooks'
import type { BracketDivisionGroup, Game } from '../../lib/types'

export function BracketPage() {
  const { siteMode, siteModeResolved } = useSiteMode()
  const [search] = useSearchParams()
  const yearParam = search.get('year')
  const year = yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : null
  const [divisionId, setDivisionId] = useState('')
  const { data, loading, error, reload } = useAsync(() => api.publicBracket({ year }), [year])
  const divisions = data?.divisions || []
  const active = divisions.find(({ division }) => division.id === divisionId) || divisions[0] || null
  const decided = divisions.every(({ rounds }) => rounds.some((round) => isDecider(round.round) && round.games.every((game) => gameView(game).winner)))
  const offSeason = !(error && !data) && (
    (!year && siteModeResolved && siteMode.mode === 'fundraising' && !siteMode.schedulePublished && divisions.length === 0)
    || Boolean(data && !data.tournament && divisions.length === 0)
  )

  return (
    <>
      <PageTop title={data?.tournament ? `${data.tournament.year} playoffs` : 'Playoff bracket'} lead={offSeason || !divisions.length ? undefined : decided ? 'The titles are settled.' : 'Lose and you’re out. Winners move on as scores go final.'} />
      {offSeason ? (
        <NotYet title="No bracket yet" photo={3}>Playoff matchups go up once pool play is done.</NotYet>
      ) : (
        <Band tone="wall" className="page-body">
          {error && data && <StaleNote onRetry={reload}>The bracket couldn’t refresh. This is the last one we loaded.</StaleNote>}
          {error && !data ? (
            <Trouble title="The bracket didn’t load" onRetry={reload} action={<More to="/history">Past tournaments</More>} />
          ) : loading && !data ? (
            <Loading label="Loading the bracket" />
          ) : !active ? (
            <Empty title="No bracket yet" action={<More to="/standings">See the standings</More>}>Playoff matchups go up once pool play is done.</Empty>
          ) : (
            <>
              {divisions.length > 1 && <Chips label="Division" value={active.division.id} onChange={setDivisionId} options={divisions.map(({ division }) => ({ value: division.id, label: division.name }))} />}
              <Bracket key={active.division.id} group={active} />
            </>
          )}
        </Band>
      )}
    </>
  )
}

/** Columns that lean into the next round on a wide screen, stacked rounds on a phone. */
function Bracket({ group }: { group: BracketDivisionGroup }) {
  const slots = Math.max(...group.rounds.map((round) => round.games.length))
  return (
    <section className="bracket" aria-label={`${group.division.name} bracket`}>
      {group.rounds.map((round, index) => (
        <div key={round.round} className={`bracket-round${isDecider(round.round) ? ' bracket-round--final' : ''}`}>
          <h2 className="fd-h3">{round.label}</h2>
          <ol style={{ ['--slots' as string]: slots }}>
            {round.games.map((game) => <li key={game.id} className={isDecider(round.round) ? 'bracket-final fd-band--night' : feedsNext(group, index) ? 'has-next' : undefined}><GameRow game={withoutStage(game)} showDate big={isDecider(round.round)} /></li>)}
          </ol>
        </div>
      ))}
    </section>
  )
}

const isDecider = (round: string) => round === 'final'

/** Joining lines only make sense when the next round is exactly half this one. */
function feedsNext(group: BracketDivisionGroup, index: number) {
  const next = group.rounds[index + 1]
  return Boolean(next) && next.games.length * 2 === group.rounds[index].games.length
}

/** The column already says which round and division it is. */
function withoutStage(game: Game): Game {
  return { ...game, division: null, bracketRound: null, phase: 'pool', homeTeam: game.homeTeam && { ...game.homeTeam, division: '' }, awayTeam: game.awayTeam && { ...game.awayTeam, division: '' } } as Game
}
