import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatGuamDate, formatGuamTime, guamDayLabel } from '../../lib/datetime'
import { gameOffer, gameStage, gameView, isPlaceholderTeam, plainStats, publicStatusNote, sellsTickets, teamName } from '../../lib/gameView'
import { safeHttpsHref } from '../../lib/urls'
import type { Game, RosterEntry } from '../../lib/types'
import { gameResultLabel } from '../../lib/games'
import { GameBoxScoreButton } from '../GameBoxScoreDrawer'
import { Out } from './kit'
import { Led } from './Led'
import { TicketLink, usePayCheck, usePayLink } from './PayLinks'

function TeamSide({ game, side, lit }: { game: Game; side: 'home' | 'away'; lit?: boolean }) {
  const view = gameView(game)
  const team = side === 'home' ? game.homeTeam : game.awayTeam
  const score = side === 'home' ? game.homeScore : game.awayScore
  const won = view.winner === side
  const lost = Boolean(view.winner) && !won
  const name = teamName(team)
  return (
    <div className={`game-side${won ? ' is-winner' : ''}${lost ? ' is-loser' : ''}`}>
      {team && !isPlaceholderTeam(team) ? <Link to={`/teams/${team.id}`}>{name}</Link> : <span className="game-side-tbd">{name}</span>}
      {won && <span className="sr-only">(winner)</span>}
      {view.scored && (lit ? <Led slots={2} tone={lost ? 'red' : 'amber'}>{score!}</Led> : <strong>{score}</strong>)}
    </div>
  )
}

function activeRoster(entries?: RosterEntry[]) {
  return (entries || []).filter((entry) => entry.active)
}

function Rosters({ game }: { game: Game }) {
  const sides = [game.awayTeam, game.homeTeam].map((team) => ({ team, entries: activeRoster(team?.rosterEntries) }))
  if (!sides.some(({ entries }) => entries.length)) return null
  return (
    <details className="game-rosters">
      <summary>Rosters</summary>
      <div>
        {sides.map(({ team, entries }, index) => (
          <section key={team?.id || index}>
            <h4>{teamName(team)}</h4>
            {entries.length ? <RosterList entries={entries} /> : <p>No roster posted.</p>}
          </section>
        ))}
      </div>
    </details>
  )
}

export function RosterList({ entries }: { entries: RosterEntry[] }) {
  return (
    <ul className="roster-list">
      {entries.map((entry) => (
        <li key={entry.id}>
          <span>{entry.jerseyNumber ? `#${entry.jerseyNumber}` : ''}</span>
          <strong>{entry.name}</strong>
          {(entry.nickname || entry.position) && <small>{[entry.nickname && `“${entry.nickname}”`, entry.position].filter(Boolean).join(' · ')}</small>}
        </li>
      ))}
    </ul>
  )
}

/** One game on two lines: who, the score or the time, and only the links that exist. */
export function GameRow({ game, ticketUrl, rosters = false, big = false, heading, showDate = false, lit = big, record = false }: {
  game: Game
  ticketUrl?: string | null
  rosters?: boolean
  big?: boolean
  heading?: 'h2' | 'h3'
  /** 'year' on pages that mix years, so every date carries its own. */
  showDate?: boolean | 'year'
  /** One of the scores on record, which never has a ticket. */
  record?: boolean
  /** Scores in scoreboard digits, for games shown on a dark board. */
  lit?: boolean
}) {
  const view = gameView(game)
  const over = !sellsTickets(game)
  const { selling, season } = usePayCheck()
  const offer = record ? null : gameOffer(game, { selling, season, fallback: ticketUrl })
  const tickets = usePayLink(offer) !== 'none'
  const stream = safeHttpsHref(game.streamUrl)
  const boxScore = game.status === 'final' && Boolean(game.hasPublishedBoxScore)
  const venue = game.venue && !/\bjungle\b/i.test(game.venue) ? game.venue : null
  const stage = gameStage(game)
  const Heading = heading
  // Two empty sides say one thing: nobody is in this game yet.
  const open = teamName(game.awayTeam, '') === '' && teamName(game.homeTeam, '') === ''
  // Looking back, the day is enough. On the night, the time is.
  const played = !showDate && (view.tone === 'final' || view.tone === 'live' || view.tone === 'off' || view.tone === 'quiet') && !game.dateOnly ? formatGuamTime(game.startTime) : null
  const leaders = game.topPerformers || []
  // "Final, overtime" already says what this note would.
  const said = /overtime/i.test(view.label) ? /^overtime championship win\.?$/i : null
  const statusNote = publicStatusNote(game.statusNote)
  const note = statusNote && said?.test(statusNote) ? null : statusNote
  const decided = game.status === 'final' && game.officialWinnerTeamId ? gameResultLabel(game) : null

  return (
    <article className={`game-row game-row--${view.tone}${big ? ' game-row--big' : ''}`}>
      {Heading && <Heading className="sr-only">{teamName(game.awayTeam)} at {teamName(game.homeTeam)}</Heading>}
      <div className="game-when">
        <strong className={`game-state game-state--${view.tone}`}>{view.label}</strong>
        {(showDate || played) && <span>{[showDate && shortDay(game, showDate === 'year'), played].filter(Boolean).join(', ')}</span>}
        {stage && <span>{stage}</span>}
        {venue && <span>{venue}</span>}
      </div>
      <div className="game-sides" role="group" aria-label="Matchup">
        {open ? <div className="game-side"><span className="game-side-tbd">To be decided</span></div> : (
          <>
            <TeamSide game={game} side="away" lit={lit} />
            <TeamSide game={game} side="home" lit={lit} />
          </>
        )}
      </div>
      {(decided || leaders.length > 0 || note || tickets || stream || boxScore) && (
        <div className="game-extra">
          {decided && <span>{decided}</span>}
          {leaders.length > 0 && <span><strong>In this game:</strong> {plainStats(leaders.join(leaders.some((line) => line.includes(',')) ? '; ' : ', '))}</span>}
          {note && <span>{note}</span>}
          <GameBoxScoreButton game={game} />
          {stream && <Out href={stream}>{over ? 'Watch the replay' : 'Watch'}</Out>}
          {tickets && <TicketLink offer={offer}>{safeHttpsHref(game.ticketUrl) ? 'Tickets' : 'Tournament tickets'}</TicketLink>}
        </div>
      )}
      {rosters && <Rosters game={game} />}
    </article>
  )
}

/**
 * GSPN gave no day for these games. In 2023 it printed "Weekend results", so the archive's
 * date is only the Saturday. In 2026 the date is the story's own.
 */
const looseDates: Record<string, string> = { '2023-07-15': 'Weekend of', '2026-07-25': 'Reported' }

/** "July 30" this year, "July 30, 2021" for any other or when the year is asked for. */
function shortDay({ startTime, dateOnly }: Pick<Game, 'startTime' | 'dateOnly'>, withYear = false) {
  const loose = dateOnly && looseDates[startTime.slice(0, 10)]
  if (loose) return `${loose} ${formatGuamDate(startTime, { month: 'long' })}`
  const year = formatGuamDate(startTime, { month: undefined, day: undefined, year: 'numeric' })
  const day = guamDayLabel(startTime).replace(/^[^,]+,\s*/, '')
  return (!withYear && year === String(new Date().getFullYear())) || day.includes(year) ? day : `${day}, ${year}`
}

export function groupByDay(games: Game[]) {
  const days = new Map<string, Game[]>()
  games.forEach((game) => {
    const day = guamDayLabel(game.startTime)
    days.set(day, [...(days.get(day) || []), game])
  })
  return [...days.entries()]
}

export function dayId(day: string) {
  return `day-${day.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
}

/** Games grouped under the day they were played. */
export function GameDays({ games, level = 2, ticketUrl, aside }: { games: Game[]; level?: 2 | 3; ticketUrl?: string | null; aside?: (day: string) => ReactNode }) {
  const days = useMemo(() => groupByDay(games), [games])
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <div className="game-days">
      {days.map(([day, list]) => (
        <section key={day} id={dayId(day)} className="game-day">
          <div className="game-day-head"><Heading className="fd-h3">{day}</Heading>{aside?.(day)}</div>
          <div className="game-list">{list.map((game) => <GameRow key={game.id} game={game} ticketUrl={ticketUrl} />)}</div>
        </section>
      ))}
    </div>
  )
}
