import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChampionsBoard } from '../../components/public/ChampionsBoard'
import { ClassBanner } from '../../components/public/ClassBanner'
import { ClassFinder } from '../../components/public/ClassFinder'
import { Band, Chips, PageTop, StaleNote } from '../../components/public/kit'
import { Photo } from '../../components/public/Photo'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { classLegacy, countsAsTitle, divisionsBegan, mergeChampionRecords, missingYears, titleRule } from '../../lib/classLegacy'
import { graduationYearForClassKey } from '../../lib/classes'
import { graduationYearFor } from '../../lib/history'
import { useAsync } from '../../lib/hooks'
import { photoNotes } from '../../lib/photos'
import { tournamentPhase } from '../../lib/season'
import type { TournamentChampion } from '../../lib/types'

const topPhoto = photoNotes.find((note) => note.url.endsWith('2022/07/DSC08418.jpg')) || null

export function HistoryPage() {
  const { siteMode } = useSiteMode()
  const { data, error, reload } = useAsync(async () => (await api.publicChampions()).championRecords, [])
  // The bundled record is the same history, so the page never has to wait or go blank.
  const records = useMemo(() => mergeChampionRecords(data || []), [data])
  const decades = useMemo(() => [...new Set(records.map((record) => Math.floor(record.year / 10) * 10))].sort((a, b) => b - a), [records])
  const [decade, setDecade] = useState<number | null>(null)
  const shownDecade = decade ?? decades[0]
  const shown = records.filter((record) => Math.floor(record.year / 10) * 10 === shownDecade)
  const gaps = missingYears(records).filter((year) => Math.floor(year / 10) * 10 === shownDecade)
  const leaders = useMemo(() => titleLeaders(records), [records])
  const first = records[records.length - 1]?.year
  const last = records[0]?.year
  const open = siteMode.tournament && siteMode.tournament.year > last ? siteMode.tournament.year : null

  return (
    <>
      <PageTop
        title={`Champions, ${first} to ${last}`}
        lead="Pick a year for its scores, photos and stories."
        media={topPhoto && <Photo url={topPhoto.url} ratio="15 / 8" eager sizes="(min-width: 900px) 46vw, 100vw" credit={topPhoto.credit} />}
      />
      {Boolean(error) && <StaleNote onRetry={reload}>Live records didn’t load. You’re seeing the saved list.</StaleNote>}
      <Band tone="night" className="history-board">
        <Chips label="Decade" value={shownDecade} onChange={setDecade} options={decades.map((start) => ({ value: start, label: `${start}s` }))} />
        <h2 className="sr-only">Champions of the {shownDecade}s</h2>
        <ChampionsBoard records={shown} gaps={gaps} openYear={shownDecade === decades[0] ? open : null} />
      </Band>
      <Band tone="wall" title="Most titles" lead={[titleRule(), divisionsBegan(records)].filter(Boolean).join(' ')}>
        <ol className="title-leaders">
          {leaders.slice(0, 6).map(({ key, year, count }) => (
            <li key={key}>
              <Link to={`/classes/${key}`}>
                <ClassBanner small legacy={classLegacy(year, records)} />
                <span className="sr-only">Class of {year}, {count} {count === 1 ? 'title' : 'titles'}</span>
              </Link>
            </li>
          ))}
        </ol>
      </Band>
      <ClassFinder hostNote={siteMode.tournament ? `${tournamentPhase(siteMode.tournament) === 'after' ? 'Hosted' : 'Hosting'} in ${siteMode.tournament.year}` : undefined} championRecords={data || undefined} hostYear={graduationYearFor(siteMode.hostCampaign?.hostClass)} lastYear={Math.max(last, new Date().getFullYear() - 1)} />
    </>
  )
}

export function titleLeaders(records: TournamentChampion[]) {
  const counts = new Map<string, number>()
  records.filter((record) => countsAsTitle(record) && record.status === 'completed')
    .forEach((record) => record.championComponents.forEach((key) => counts.set(key, (counts.get(key) || 0) + 1)))
  return [...counts.entries()]
    .flatMap(([key, count]) => {
      const year = graduationYearForClassKey(key)
      return year && /^\d{2}$/.test(key) ? [{ key, year, count }] : []
    })
    .sort((a, b) => b.count - a.count || a.year - b.year)
}
