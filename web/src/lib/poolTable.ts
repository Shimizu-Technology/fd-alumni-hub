import { hasScore } from './games'
import { gameView, isPlaceholderTeam } from './gameView'
import type { DivisionStandingsGroup, Game, TeamSummary } from './types'

const same = (one?: string | null, other?: string | null) => (one || '').trim().toLowerCase() === (other || '').trim().toLowerCase()
const fatherAndSon = (team: TeamSummary) => [team.displayName, team.classYearLabel].some((name) => /^(?:class\s+)?(?:\d+s?\s+)?FS\d*$/i.test(name?.trim() || '') || /father[\s-]*son/i.test(name || ''))

/** The pool games a table is made of, by the ids the API gives. The same rules as Game#standings_exclusion_reason there. */
export function tableGames(games: Game[], groups: DivisionStandingsGroup[]) {
  const divisions = new Set(groups.map(({ division }) => division.id))
  return games.filter((game) => {
    const teams = [game.homeTeam, game.awayTeam]
    if (game.phase !== 'pool' || game.status === 'cancelled' || game.placeholder) return false
    if (!teams.every((team) => team && divisions.has(team.divisionId || '') && !isPlaceholderTeam(team) && !fatherAndSon(team))) return false
    // A label that matches neither team is a mistake, and the game counts for nobody until it is put right.
    return game.divisionId ? teams.some((team) => team!.divisionId === game.divisionId) : !game.division || teams.some((team) => same(team!.division, game.division))
  })
}

/** The API's own test of a result: a final with both scores, or a forfeit with a winner. */
export const isCounted = (game: Game) => game.status === 'final' && (hasScore(game) || (game.resultOutcome === 'forfeit' && Boolean(game.officialWinnerTeamId)))

/**
 * Does this table say what the finals beside it say? Every team's wins, losses and
 * points are worked out from the games and compared by id. There is no allowance:
 * if anything differs, for whatever reason, the table isn't shown.
 */
export function tableAgrees(games: Game[], groups: DivisionStandingsGroup[]) {
  const records = new Map<string, { wins: number; losses: number; points: number }>()
  const record = (id: string) => records.get(id) || records.set(id, { wins: 0, losses: 0, points: 0 }).get(id)!
  tableGames(games, groups).filter(isCounted).forEach((game) => {
    const [home, away] = [record(game.homeTeam!.id), record(game.awayTeam!.id)]
    const { winner } = gameView(game)
    const margin = (game.homeScore || 0) - (game.awayScore || 0)
    home.points += margin
    away.points -= margin
    if (winner === 'home') { home.wins += 1; away.losses += 1 }
    if (winner === 'away') { away.wins += 1; home.losses += 1 }
  })
  const rows = groups.flatMap(({ standings }) => standings)
  const listed = new Set(rows.map(({ team }) => team.id))
  return [...records.keys()].every((id) => listed.has(id)) && rows.every(({ team, wins, losses, pointDifferential }) => {
    const { wins: won, losses: lost, points } = records.get(team.id) || { wins: 0, losses: 0, points: 0 }
    return wins === won && losses === lost && pointDifferential === points
  })
}
