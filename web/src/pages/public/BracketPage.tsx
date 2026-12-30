import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GameRow } from '../../components/public/Games'
import { Band, Chips, Empty, Loading, More, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { NotYet } from '../../components/public/NotYet'
import { payCheck, PayLinks, usePayRefresh } from '../../components/public/PayLinks'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { gameView, isPlaceholderTeam, offersTickets, teamName } from '../../lib/gameView'
import { useAsync } from '../../lib/hooks'
import type { BracketDivisionGroup, Game } from '../../lib/types'

/** Standings don't decide who plays whom, so nothing here points at them. */
const boardSetsIt = 'The tournament board sets the bracket. Matchups go up once pool play is done.'

export function BracketPage() {
  const { siteMode, siteModeResolved } = useSiteMode()
  const [search] = useSearchParams()
  const yearParam = search.get('year')
  const year = yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : null
  const [divisionId, setDivisionId] = useState('')
  const page = useAsync(() => api.publicBracket({ year }), [year])
  const { data, loading, error, reload } = page
  const divisions = data?.divisions || []
  usePayRefresh(page, offersTickets(divisions.flatMap(({ rounds }) => rounds.flatMap(({ games }) => games)), data?.tournament))
  const active = divisions.find(({ division }) => division.id === divisionId) || divisions[0] || null
  const decided = divisions.every(({ rounds }) => rounds.some((round) => isDecider(round.round) && round.games.every((game) => gameView(game).winner)))
  const offSeason = !(error && !data) && (
    (!year && siteModeResolved && siteMode.mode === 'fundraising' && !siteMode.schedulePublished && divisions.length === 0)
    || Boolean(data && !data.tournament && divisions.length === 0)
  )

  return (
    <PayLinks check={payCheck(page, data)}>
      <PageTop title={data?.tournament ? `${data.tournament.year} playoffs` : 'Playoff bracket'} lead={offSeason || !divisions.length ? undefined : decided ? 'The titles are settled.' : 'Lose and you’re out. Winners move on as scores go final.'} />
      {offSeason ? (
        <NotYet title="No bracket yet" photo="bracket">{boardSetsIt}</NotYet>
      ) : (
        <Band tone="wall" className="page-body">
          {error && data && <StaleNote onRetry={reload}>The bracket couldn’t refresh. This is the last one we loaded.</StaleNote>}
          {error && !data ? (
            <Trouble title="The bracket didn’t load" onRetry={reload} action={<More to="/history">Past tournaments</More>} />
          ) : loading && !data ? (
            <Loading label="Loading the bracket" />
          ) : !active ? (
            <Empty title="No bracket yet" action={<More to="/schedule">See the schedule</More>}>{boardSetsIt}</Empty>
          ) : (
            <>
              {divisions.length > 1 && <Chips label="Division" value={active.division.id} onChange={setDivisionId} options={divisions.map(({ division }) => ({ value: division.id, label: division.name }))} />}
              <Bracket key={active.division.id} group={active} />
            </>
          )}
        </Band>
      )}
    </PayLinks>
  )
}

/** Columns that lead into the next round on a wide screen, stacked rounds on a phone. */
function Bracket({ group }: { group: BracketDivisionGroup }) {
  const rounds = inBracketOrder(group.rounds)
  const slots = Math.max(...rounds.map((round) => round.games.length))
  return (
    <section className="bracket" aria-label={`${group.division.name} bracket`}>
      {rounds.map((round, index) => {
        const decider = isDecider(round.round)
        return (
          <div key={round.round} className={`bracket-round${decider ? ' bracket-round--final' : ''}`}>
            <h2 className="fd-h3">{round.label}</h2>
            <ol style={{ ['--slots' as string]: slots }}>
              {byTime(round.games).map(({ game, slot }) => (
                <li key={game.id} style={{ ['--slot' as string]: slot }} className={[joins(rounds, index) && (slot % 2 ? 'has-next has-next--up' : 'has-next'), index > 0 && joins(rounds, index - 1) && 'has-past'].filter(Boolean).join(' ') || undefined}>
                  <div className={`game-board${decider ? ' game-board--final' : ''} fd-band--night`}><GameRow game={named(withoutStage(game), rounds[index - 1]?.games)} showDate lit big={decider} /></div>
                </li>
              ))}
            </ol>
          </div>
        )
      })}
    </section>
  )
}

type Round = BracketDivisionGroup['rounds'][number]

const isDecider = (round: string) => round === 'final'

/** Puts the games that meet in the next round side by side, top side first. */
export function inBracketOrder(rounds: Round[]) {
  const ordered = [...rounds]
  for (let index = ordered.length - 2; index >= 0; index -= 1) {
    const after = ordered[index + 1].games
    const place = (game: Game) => {
      const at = after.findIndex((next) => next.id === game.nextGameId)
      return at < 0 ? Infinity : at * 2 + (game.nextGameSlot === 'home' ? 1 : 0)
    }
    ordered[index] = { ...ordered[index], games: [...ordered[index].games].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b))) }
  }
  return ordered
}

/** On a phone a round is a list, so it runs in the order it's played. Beside the next round each game keeps its slot. */
function byTime(games: Game[]) {
  return games.map((game, slot) => ({ game, slot })).sort((a, b) => Date.parse(a.game.startTime) - Date.parse(b.game.startTime) || a.slot - b.slot)
}

/** A line is only drawn where the organizers linked every game in the round to the one it feeds. */
function joins(rounds: Round[], index: number) {
  const games = rounds[index].games
  const next = rounds[index + 1]?.games || []
  return next.length > 0 && games.length === next.length * 2 && games.every((game, position) => game.nextGameId === next[Math.floor(position / 2)].id)
}

/** An empty side says whose winner it is waiting for, when the games are linked and both teams are known. */
export function named(game: Game, before: Game[] = []): Game {
  const waiting = (side: 'home' | 'away') => {
    const feeder = before.find((past) => past.nextGameId === game.id && past.nextGameSlot === side)
    if (!feeder || isPlaceholderTeam(feeder.homeTeam) || isPlaceholderTeam(feeder.awayTeam)) return undefined
    return { displayName: `Winner of ${teamName(feeder.awayTeam)} vs ${teamName(feeder.homeTeam)}` } as Game['homeTeam']
  }
  return { ...game, homeTeam: game.homeTeam || waiting('home'), awayTeam: game.awayTeam || waiting('away') }
}

/** The column already says which round and division it is. */
function withoutStage(game: Game): Game {
  return { ...game, division: null, bracketRound: null, phase: 'pool', homeTeam: game.homeTeam && { ...game.homeTeam, division: '' }, awayTeam: game.awayTeam && { ...game.awayTeam, division: '' } } as Game
}
