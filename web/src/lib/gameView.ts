import { formatGuamTime } from './datetime'
import type { Game, TeamSummary } from './types'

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
  if (/^winner of .+ and .+$/i.test(name)) return name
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
  const scored = game.homeScore !== null && game.awayScore !== null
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

export function hasResult(game: Game) {
  const view = gameView(game)
  return view.scored || Boolean(view.winner)
}

/** What kind of game it is, when it isn't ordinary pool play. */
export function gameStage(game: Game) {
  const round = { play_in: 'Play-in', round_of_16: 'Round of 16', quarterfinal: 'Quarterfinal', semifinal: 'Semifinal', final: 'Final', third_place: 'Third place' }[game.bracketRound as string]
  const division = game.division || (game.homeTeam?.division === game.awayTeam?.division ? game.homeTeam?.division : null)
  const phase = round || { playoff: 'Playoff', fatherson: 'Father & Son', exhibition: 'Exhibition' }[game.phase as string]
  return [division, phase].filter(Boolean).join(' ')
}
