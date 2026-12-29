import { formatGuamDate, formatGuamDateTime } from './datetime'
import type { Division, Game, RelatedGameSummary, Tournament, Team } from './types'

export const DEFAULT_GAME_VENUE = 'The Jungle'

const TENTATIVE_DATE_PATTERN = /\b(?:tentative|tbd|tba|target)\b/i

export function isTentativeDateText(value?: string | null): boolean {
  return Boolean(value && TENTATIVE_DATE_PATTERN.test(value))
}

export function formatTournamentWindow(tournament?: Pick<Tournament, 'startDate' | 'endDate'> | null) {
  if (!tournament?.startDate && !tournament?.endDate) return 'Dates pending'
  if (!tournament.endDate) return formatGuamDate(tournament.startDate!, { year: 'numeric' })
  if (!tournament.startDate) return formatGuamDate(tournament.endDate, { year: 'numeric' })

  if (tournament.startDate === tournament.endDate) {
    return formatGuamDate(tournament.endDate, { year: 'numeric' })
  }

  const sameYear = tournament.startDate.slice(0, 4) === tournament.endDate.slice(0, 4)
  const start = formatGuamDate(tournament.startDate, { year: sameYear ? undefined : 'numeric' })
  const end = formatGuamDate(tournament.endDate, { year: 'numeric' })
  return `${start}–${end}`
}

export function gameMatchupLabel(game?: Pick<Game, 'homeTeam' | 'awayTeam'> | Pick<RelatedGameSummary, 'homeTeam' | 'awayTeam'> | null) {
  if (!game) return 'No game selected'

  const away = game.awayTeam?.displayName || 'Away team'
  const home = game.homeTeam?.displayName || 'Home team'
  return `${away} at ${home}`
}

export function gameOptionLabel(game: Game | RelatedGameSummary) {
  return `${formatGuamDateTime(game.startTime)} · ${gameMatchupLabel(game)}`
}

export function divisionSelectOptions(divisions: Division[], currentName?: string | null) {
  const options = divisions.map((division) => ({ id: division.id, name: division.name }))
  if (currentName && !options.some((division) => division.name === currentName)) {
    options.push({ id: '', name: currentName })
  }
  return options
}

export function divisionNameById(divisionId: string | null | undefined, divisions: Division[]) {
  return divisions.find((division) => division.id === divisionId)?.name || ''
}

export function teamDivision(teamId: string, teams: Team[]) {
  return teams.find((team) => team.id === teamId)?.division || ''
}

type GameResult = Pick<RelatedGameSummary, 'homeScore' | 'awayScore' | 'homeTeam' | 'awayTeam' | 'officialWinnerTeamId' | 'resultOutcome'>

export function gameResultLabel(game?: GameResult | null) {
  if (!game) return null
  const officialWinner = [game.homeTeam, game.awayTeam].find((team) => team && team.id === game.officialWinnerTeamId)
  if (game.resultOutcome === 'forfeit') return officialWinner ? `${officialWinner.displayName} wins by forfeit` : 'Forfeit'
  if (game.resultOutcome === 'shootout' && officialWinner) return `${officialWinner.displayName} wins the shootout`
  if (officialWinner) return `Winner: ${officialWinner.displayName}`
  if (game.officialWinnerTeamId) {
    return game.resultOutcome === 'shootout' ? 'Shootout winner recorded' : 'Official winner recorded'
  }
  if (!hasScore(game)) return null
  if (game.homeScore === game.awayScore) return 'Tie score'

  const winner = game.homeScore > game.awayScore ? game.homeTeam?.displayName : game.awayTeam?.displayName
  return winner ? `Winner: ${winner}` : 'Winner recorded'
}

/** Both sides have a real number. A score the server left out isn't a zero. */
export function hasScore<T extends { homeScore?: number | null; awayScore?: number | null }>(game: T): game is T & { homeScore: number; awayScore: number } {
  return Number.isFinite(game.homeScore) && Number.isFinite(game.awayScore)
}

const longDay = (day: string, year = false) => formatGuamDate(day, { month: 'long', year: year ? 'numeric' : undefined })

/** The same dates in full: "June 25 to July 16, 2027". */
export function longTournamentWindow(tournament?: Pick<Tournament, 'startDate' | 'endDate'> | null) {
  const { startDate, endDate } = tournament || {}
  if (!startDate || !endDate || startDate === endDate) return formatTournamentWindow(tournament)
  return `${longDay(startDate, startDate.slice(0, 4) !== endDate.slice(0, 4))} to ${longDay(endDate, true)}`
}
