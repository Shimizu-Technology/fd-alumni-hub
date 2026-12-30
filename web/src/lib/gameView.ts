import { formatGuamTime, guamDayLabel } from './datetime'
import { hasScore } from './games'
import { tournamentPhase } from './season'
import type { Game, TeamSummary, Tournament } from './types'
import { safeHttpsHref } from './urls'

const DIVISION_BY_LETTER: Record<string, string> = { M: 'Maroon', G: 'Gold', P: 'Platinum' }

/**
 * The name people use for a team: "2006", "2016/17", "12 Pack". Imported
 * archive rows carry "Class" in front and bracket codes such as WMP4.
 */
export function teamName(team?: Pick<TeamSummary, 'displayName'> | null, fallback = 'To be decided') {
  const name = (team?.displayName || '').replace(/^class\s+(?:of\s+)?/i, '').trim()
  if (!name || /^tb[ad]$/i.test(name)) return fallback
  const winner = /^W([MGP])P(\d+)$/i.exec(name)
  if (winner) return `Winner, ${DIVISION_BY_LETTER[winner[1].toUpperCase()]} game ${winner[2]}`
  if (/^winner of .+ (?:and|vs) .+$/i.test(name)) return name
  const slot = /^(winner|loser)(?:\s+of)?\s+(?:([MGP])?(QF|SF)(\d+)|(.+))$/i.exec(name)
  if (slot) {
    const who = slot[1][0].toUpperCase() + slot[1].slice(1).toLowerCase()
    if (!slot[3]) return `${who}, ${slot[5]}`
    const round = slot[3].toUpperCase() === 'QF' ? 'quarterfinal' : 'semifinal'
    return `${who}, ${[slot[2] && DIVISION_BY_LETTER[slot[2].toUpperCase()], round, slot[4]].filter(Boolean).join(' ')}`
  }
  const family = /^FS\s?(\d*)$/i.exec(name)
  if (family) return `Father & Son${family[1] ? ` ${family[1]}` : ''}`
  return name
}

/** Bracket codes and TBDs stand in for a team that wasn't filled in. */
export function isPlaceholderTeam(team?: Pick<TeamSummary, 'displayName'> | null) {
  const name = teamName(team, '')
  return !name || /^(Winner|Loser)(, | of )/.test(name)
}

export type GameView = {
  label: string
  tone: 'live' | 'final' | 'next' | 'off' | 'quiet'
  scored: boolean
  winner: 'home' | 'away' | null
}

const GAME_LENGTH_MS = 3 * 60 * 60 * 1000

export function gameView(game: Game, now = Date.now()): GameView {
  const scored = hasScore(game)
  let winner: GameView['winner'] = null
  if (game.status === 'final') {
    if (game.officialWinnerTeamId) winner = game.officialWinnerTeamId === game.homeTeamId ? 'home' : game.officialWinnerTeamId === game.awayTeamId ? 'away' : null
    else if (scored && game.homeScore !== game.awayScore) winner = game.homeScore! > game.awayScore! ? 'home' : 'away'
  }
  const view = (label: string, tone: GameView['tone']): GameView => ({ label, tone, scored, winner })

  if (game.status === 'live') return view('Live', 'live')
  if (game.status === 'final') {
    const how = { overtime: 'Final, overtime', shootout: 'Final, shootout', forfeit: 'Forfeit' }[game.resultOutcome as string]
    return view(how || (scored || winner ? 'Final' : 'Final, no score on record'), 'final')
  }
  if (game.status === 'cancelled') return view('Cancelled', 'off')
  if (game.status === 'postponed') return view('Postponed', 'off')
  if (game.status === 'delayed') return view('Delayed', 'off')

  const start = Date.parse(game.startTime)
  const length = game.dateOnly ? 24 * 60 * 60 * 1000 : GAME_LENGTH_MS
  // The night of a game, a missing score is just late. After that it's a gap in the record.
  if (Number.isFinite(start) && start + length < now) return view(now - start < 36 * 60 * 60 * 1000 ? 'No score yet' : 'No score on record', 'quiet')
  return view(!Number.isFinite(start) || game.dateOnly ? 'Time TBA' : formatGuamTime(game.startTime), 'next')
}

/** An organizer's note on a game, without reminders to themselves about a missing score. */
export function publicStatusNote(note?: string | null) {
  const kept = (note || '').split(/;\s*/).filter((part) => part.trim() && !/exact score|full video|\bpending\b|\bsource\s*=/i.test(part))
  const text = kept.join('; ').replace(/\bOT\b/g, 'overtime').trim()
  return text ? text[0].toUpperCase() + text.slice(1) : null
}

/** Box-score shorthand in words: "14 pts, 12 reb" is "14 points, 12 rebounds". */
export function plainStats(text: string) {
  return text
    .replace(/\bpts\b/g, 'points').replace(/\breb\b/g, 'rebounds').replace(/\bast\b/g, 'assists').replace(/\bstl\b/g, 'steals')
    .replace(/\b(\d+)\/(\d+) 3PT\b/g, '$1 of $2 threes').replace(/\b3PM\b/g, 'threes').replace(/\b2nd-half\b/g, 'second-half').replace(/\bin 1st half\b/g, 'in the first half').replace(/\b3s\b/g, 'threes')
    .replace(/\b(\d+)-(\d+) inside the arc\b/g, '$1 of $2 inside the arc')
}

/**
 * The 2025 import holds its Maroon final twice: once as the empty "winner of
 * game 14 against winner of game 15" slot, and once with the teams and score.
 * An empty final goes when the same division's final from that day has a result.
 * Any other round is a real game that nobody has filled in yet, so it stays.
 */
export function withoutFilledSlots(games: Game[]) {
  const finals = games.filter((game) => game.bracketRound === 'final' && !isOpenSlot(game) && hasResult(game))
  return games.filter((game) => {
    const same = (other: Game) => other.division === game.division && guamDayLabel(other.startTime) === guamDayLabel(game.startTime)
    return !(isOpenFinal(game) && finals.some(same) && games.filter((other) => isOpenFinal(other) && same(other)).length === 1)
  })
}

/** Marked as a final, or, like the 2025 import, two unnamed winners with no round given. */
function isOpenFinal(game: Game) {
  const winners = [game.homeTeam, game.awayTeam].every((team) => /^Winner\b/.test(teamName(team, '')))
  return isOpenSlot(game) && (game.bracketRound === 'final' || (!game.bracketRound && winners))
}

function isOpenSlot(game: Game) {
  return game.phase === 'playoff' && !hasResult(game) && isPlaceholderTeam(game.homeTeam) && isPlaceholderTeam(game.awayTeam)
}

/** Tickets to a game that is over, or never played, are no use to anyone. The organizers' preview follows the same rule. */
export function sellsTickets(game: Game) {
  const { tone } = gameView(game)
  return tone !== 'final' && tone !== 'quiet' && game.status !== 'cancelled'
}

/** Is this tournament done? Nobody gets into it any more, whatever its games were left saying. */
export function seasonOver(tournament?: Pick<Tournament, 'startDate' | 'endDate' | 'status'> | null) {
  return tournament?.status === 'completed' || tournament?.status === 'cancelled' || tournamentPhase(tournament) === 'after'
}

/**
 * Where to get into this game, or null. A game that never got a new date stays
 * "postponed" for good, so it sells only while its tournament is still on. One
 * that runs past the planned last day has its own date, or is live, and does.
 */
export function gameTickets(game: Game, season: Parameters<typeof seasonOver>[0], fallback?: string | null) {
  if (!season || !sellsTickets(game)) return null
  const { tone } = gameView(game)
  const extended = season.status !== 'completed' && season.status !== 'cancelled' && (tone === 'live' || tone === 'next')
  return !seasonOver(season) || extended ? safeHttpsHref(game.ticketUrl) || safeHttpsHref(fallback) : null
}

export function hasResult(game: Game) {
  const view = gameView(game)
  return view.scored || Boolean(view.winner)
}

/** A pool game the standings can count, as far as the game itself says. The same rules as the API's. */
export function countsInStandings(game: Game) {
  const teams = [game.homeTeam, game.awayTeam]
  if (game.phase !== 'pool' || game.status === 'cancelled' || game.placeholder || /^special$/i.test(game.division || '')) return false
  if (teams.some((team) => !team || isPlaceholderTeam(team) || team.divisionId === null)) return false
  return !game.divisionId || teams.every((team) => team!.divisionId === undefined) || teams.some((team) => team!.divisionId === game.divisionId)
}

/** What kind of game it is, when it isn't ordinary pool play. */
export function gameStage(game: Game) {
  const round = { play_in: 'Play-in', round_of_16: 'Round of 16', quarterfinal: 'Quarterfinal', semifinal: 'Semifinal', final: 'Final', third_place: 'Third place' }[game.bracketRound as string]
  const division = game.division || (game.homeTeam?.division === game.awayTeam?.division ? game.homeTeam?.division : null)
  const phase = round || { playoff: 'Playoff', fatherson: 'Father & Son', exhibition: 'Exhibition' }[game.phase as string]
  return [division, phase].filter(Boolean).join(' ')
}
