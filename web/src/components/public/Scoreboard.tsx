import { Link } from 'react-router-dom'
import { gameView } from '../../lib/gameView'
import type { Game } from '../../lib/types'
import { GameRow } from './Games'

/** Home during the tournament: what is on the floor now, then the rest of the night. */
export function Scoreboard({ games, night, ticketUrl }: { games: Game[]; night?: string | null; ticketUrl?: string | null }) {
  const live = games.filter((game) => game.status === 'live')
  const rest = games.filter((game) => game.status !== 'live')
  const next = rest.find((game) => gameView(game).tone === 'next')
  const lead = live.length ? live : next ? [next] : []
  const others = rest.filter((game) => !lead.includes(game))
  return (
    <section className="scoreboard fd-band--night" aria-labelledby="scoreboard-title">
      <div className="fd-wrap">
        <header className="scoreboard-head">
          <h1 id="scoreboard-title" className="fd-h1">Tonight in The&nbsp;Jungle</h1>
          {night && <p>{night}</p>}
        </header>
        {!games.length && <p className="fd-lead">No games are on tonight’s list yet. Scores show up here when a game tips off.</p>}
        <div className={`scoreboard-grid${lead.length && others.length ? ' scoreboard-grid--split' : ''}`}>
          {lead.length > 0 && <div>{lead.map((game) => <GameRow key={game.id} game={game} big heading="h2" ticketUrl={ticketUrl} />)}</div>}
          {others.length > 0 && <div className="game-list">{others.map((game) => <GameRow key={game.id} game={game} heading="h2" ticketUrl={ticketUrl} />)}</div>}
        </div>
        <div className="fd-actions">
          <Link className="fd-btn" to="/today">Tonight’s full guide</Link>
          <Link className="fd-link" to="/schedule">All games</Link>
        </div>
      </div>
    </section>
  )
}
