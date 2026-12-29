import { Link } from 'react-router-dom'
import { recordTag, shortClass, tidyScore } from '../../lib/classLegacy'
import type { TournamentChampion } from '../../lib/types'
import { Led } from './Led'

/** Year, champion, score: one painted line per title. */
export function ChampionsBoard({ records, openYear, gaps = [] }: {
  records: TournamentChampion[]
  openYear?: number | null
  /** Years nobody has a result for. They get a row, so the list never looks complete when it isn't. */
  gaps?: number[]
}) {
  const rows = [...records.map((record) => ({ year: record.year, record })), ...gaps.map((year) => ({ year, record: null }))]
    .sort((a, b) => b.year - a.year)
  return (
    <ol className="champ-board">
      {openYear && (
        <li className="champ-row champ-row--open">
          <span className="champ-year">{openYear}</span>
          <span className="champ-name">Still open</span>
        </li>
      )}
      {rows.map(({ year, record }) => {
        if (!record) {
          return <li key={year} className="champ-row champ-row--off"><span className="champ-year">{year}</span><span className="champ-name">Not on record</span></li>
        }
        const cancelled = record.status === 'cancelled'
        const tag = recordTag(record)
        const score = tidyScore(record.score)
        const over = shortClass(record.runnerUpLabel)
        return (
          <li key={record.id}>
            <Link to={`/history/${record.year}`} className={`champ-row${cancelled ? ' champ-row--off' : ''}${record.primary ? '' : ' champ-row--side'}`}>
              <span className="champ-year">{record.year}{tag && <small>{tag}</small>}</span>
              <span className="champ-name">{cancelled ? 'No tournament' : <>{/^class of/i.test(record.championLabel || '') && <small>Class of </small>}{shortClass(record.championLabel)}</>}</span>
              <span className="champ-score">
                {!cancelled && over && <span>over {over}</span>}
                {!cancelled && score && (/^\d+–\d+$/.test(score) ? <Led>{score}</Led> : <strong>{score}</strong>)}
              </span>
            </Link>
          </li>
        )
      })}
    </ol>
  )
}
