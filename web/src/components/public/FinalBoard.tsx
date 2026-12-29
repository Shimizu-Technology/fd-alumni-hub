import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { shortClass, tidyScore } from '../../lib/classLegacy'
import { classRouteKey } from '../../lib/history'
import type { TournamentChampion } from '../../lib/types'
import { Led } from './Led'

/** A title game on the gym scoreboard: winner on top, digits lit when the score is on record. */
export function FinalBoard({ record, label, children }: { record: TournamentChampion; label: string; children?: ReactNode }) {
  const points = /^(\d+)–(\d+)$/.exec(tidyScore(record.score) || '')
  const name = shortClass(record.championLabel) || 'Not on record'
  return (
    <article className={`final-board${record.primary ? '' : ' final-board--side'}`}>
      <p className="final-board-tag">{label}</p>
      <div className={points ? 'final-board-face' : 'final-board-face final-board-face--plain'}>
        <h3>
          <span className="sr-only">Class of </span>
          {record.championKey ? <Link to={`/classes/${classRouteKey(record.championKey)}`}>{name}</Link> : name}
        </h3>
        {points && <Led tone="amber">{points[1]}</Led>}
        {record.runnerUpLabel && <p>{points ? <span className="sr-only">beat </span> : 'over '}{shortClass(record.runnerUpLabel)}</p>}
        {record.runnerUpLabel && points && <Led>{points[2]}</Led>}
      </div>
      {children}
    </article>
  )
}
