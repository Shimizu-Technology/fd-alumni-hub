import { formatTournamentWindow } from '../../lib/games'
import type { Tournament } from '../../lib/types'
import { Led } from './Led'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** First night, year, last night, on the gym scoreboard. */
export function DateBoard({ tournament, failed = false }: { tournament: Tournament | null; failed?: boolean }) {
  const start = dayParts(tournament?.startDate)
  const end = dayParts(tournament?.endDate)
  if (!tournament || !start || !end) {
    return <p className="hero-dates"><strong>{tournament ? formatTournamentWindow(tournament) : failed ? 'Dates didn’t load' : 'Dates to be announced'}</strong></p>
  }
  return (
    <p className="date-board">
      <span className="sr-only">{formatTournamentWindow(tournament)}</span>
      <span aria-hidden="true"><b>{start.month}</b><Led>{start.day}</Led></span>
      <span aria-hidden="true"><Led tone="amber">{end.year}</Led></span>
      <span aria-hidden="true"><b>{end.month}</b><Led>{end.day}</Led></span>
    </p>
  )
}

/** The board before the dates arrive. */
export function DateBoardOff() {
  return (
    <p className="date-board" aria-hidden="true">
      <span><b>&nbsp;</b><Led slots={2}>{''}</Led></span>
      <span><Led tone="amber" slots={4}>{''}</Led></span>
      <span><b>&nbsp;</b><Led slots={2}>{''}</Led></span>
    </p>
  )
}

function dayParts(value?: string | null) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '')
  return match && { year: match[1], month: MONTHS[Number(match[2]) - 1], day: String(Number(match[3])) }
}
