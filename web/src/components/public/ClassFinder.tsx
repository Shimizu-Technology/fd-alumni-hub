import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { classLegacy, FIRST_CLASS_YEAR, legacyHeadline, mergeChampionRecords, recordTag, sharedWith, tidyScore, shortClass, titleBreakdown, type ClassLegacy } from '../../lib/classLegacy'
import { classTeamPhoto } from '../../lib/photos'
import { bannerBlob, shareBannerImage } from '../../lib/bannerImage'
import type { TournamentChampion } from '../../lib/types'
import { IconArrowRight } from '../Icons'
import { Photo } from './Photo'
import { ShotStage, StageFloor, type ShotHandle } from './ShotStage'

const STORAGE_KEY = 'fd-hub-class-year'

function rememberedYear(first: number, last: number) {
  try {
    const value = Number(window.localStorage.getItem(STORAGE_KEY))
    return value >= first && value <= last ? value : null
  } catch {
    return null
  }
}

function decadeName(start: number) {
  return `’${String(start).slice(-2)}s`
}

/** The decade buttons and the ten years under them. */
export function YearPicker({ year, lastYear, onPick }: { year: number | null; lastYear: number; onPick: (year: number, button: HTMLElement) => void }) {
  const [decade, setDecade] = useState(() => Math.floor((year ?? lastYear) / 10) * 10)
  useEffect(() => { if (year) setDecade(Math.floor(year / 10) * 10) }, [year])
  const decades = useMemo(() => {
    const list: number[] = []
    for (let start = FIRST_CLASS_YEAR; start <= lastYear; start += 10) list.push(start)
    return list
  }, [lastYear])

  return (
    <div className="year-picker">
      <div className="year-decades" role="group" aria-label="Decade">
        {decades.map((start) => (
          <button key={start} type="button" aria-pressed={start === decade} aria-label={`${start}s`} onClick={() => setDecade(start)}>
            {decadeName(start)}
          </button>
        ))}
      </div>
      <div className="year-grid" role="group" aria-label={`Classes of the ${decade}s`}>
        {Array.from({ length: 10 }, (_, index) => decade + index).map((option) => (
          <button key={option} type="button" aria-pressed={option === year} disabled={option > lastYear}
            onClick={(event) => onPick(option, event.currentTarget)}>
            {option}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ShareBanner({ legacy }: { legacy: ClassLegacy }) {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const cache = useRef<{ year: number; blob: Blob | null } | null>(null)
  const headline = legacyHeadline(legacy)
  const text = `FD Class of ${legacy.year}${headline ? `, ${headline}` : ''}. See our class banner: ${window.location.origin}/classes/${legacy.key}`

  useEffect(() => {
    // Draw ahead of the tap: phones only open the share sheet straight from one.
    let active = true
    setStatus('')
    cache.current = null
    if (typeof navigator.share !== 'function') return undefined
    void bannerBlob(legacy).then((blob) => {
      if (active) cache.current = { year: legacy.year, blob }
    }).catch(() => undefined)
    return () => { active = false }
  }, [legacy])

  async function save() {
    if (busy) return
    setBusy(true)
    try {
      const ready = cache.current?.year === legacy.year ? cache.current.blob : null
      const blob = ready || await bannerBlob(legacy)
      const result = blob ? await shareBannerImage(blob, legacy.year, text) : 'unavailable'
      setStatus(result === 'shared' ? 'Shared.' : result === 'downloaded' ? 'Saved to your downloads.' : result === 'unavailable' ? 'Couldn’t make the picture on this device.' : '')
    } catch {
      setStatus('Couldn’t make the picture on this device.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="share-banner">
      <button type="button" className="fd-btn fd-btn--line" onClick={save} disabled={busy}>Save or share picture</button>
      <a className="fd-link" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
      <p className="share-banner-status" role="status">{status}</p>
    </div>
  )
}

/** How many titles, and which were Gold or Platinum. */
export function LegacyHeadline({ legacy }: { legacy: ClassLegacy }) {
  const headline = legacyHeadline(legacy)
  const breakdown = titleBreakdown(legacy)
  return (
    <>
      {headline && <p className="legacy-headline">{headline}</p>}
      {breakdown && <p className="legacy-breakdown">{breakdown}</p>}
    </>
  )
}

/** Titles and finals in plain words, one per line. */
export function LegacyFacts({ legacy, limit = 4 }: { legacy: ClassLegacy; limit?: number }) {
  const rows = [
    ...legacy.titles.map((record) => ({ record, won: true })),
    ...legacy.finals.map((record) => ({ record, won: false })),
  ].sort((a, b) => b.record.year - a.record.year)
  if (!rows.length) {
    return <p className="legacy-none">This one is yours to hang. Save it, or send it to the rest of your class.</p>
  }
  const shown = rows.slice(0, limit)
  return (
    <>
      <ul className="legacy-facts">
        {shown.map(({ record, won }) => {
          const partners = won ? sharedWith(record, legacy.key) : null
          const other = shortClass(won ? record.runnerUpLabel : record.championLabel)
          const score = tidyScore(record.score)
          const tag = recordTag(record)
          return (
            <li key={`${record.id}-${won}`} className={won ? 'is-win' : undefined}>
              <strong>{record.year}</strong>
              <span>
                {won ? `Won the ${tag ? `${tag} ` : ''}title` : tag ? `${tag} runner-up` : 'Runner-up'}{partners && ` with ${partners}`}
                {other && ` ${won ? 'over' : 'to'} ${other}`}{score && `, ${score}`}
              </span>
            </li>
          )
        })}
      </ul>
      {rows.length > shown.length && <p className="legacy-more">and {rows.length - shown.length} more on the class page</p>}
    </>
  )
}

export function ClassFinder({ championRecords, hostYear, hostNote = 'Host class', lastYear, lead = false }: {
  hostNote?: string
  championRecords?: TournamentChampion[]
  /** This year's host class, shown until the visitor picks their own. */
  hostYear?: number | null
  lastYear: number
  lead?: boolean
}) {
  const [said, setSaid] = useState('')
  const sayLater = useRef(0)
  useEffect(() => () => window.clearTimeout(sayLater.current), [])
  const [picked, setPicked] = useState<number | null>(() => rememberedYear(FIRST_CLASS_YEAR, lastYear))
  const stage = useRef<ShotHandle | null>(null)
  const stageBox = useRef<HTMLDivElement | null>(null)
  const records = useMemo(() => mergeChampionRecords(championRecords), [championRecords])
  const year = picked ?? (hostYear && hostYear <= lastYear ? hostYear : lastYear)
  const legacy = useMemo(() => classLegacy(year, records), [year, records])
  const photo = classTeamPhoto(legacy.key)
  const Heading = lead ? 'h1' : 'h2'

  function pick(next: number, button: HTMLElement) {
    const box = stageBox.current?.getBoundingClientRect()
    const from = button.getBoundingClientRect()
    stage.current?.shoot(classLegacy(next, records), box?.width ? Math.min(0.95, Math.max(0.05, (from.left + from.width / 2 - box.left) / box.width)) : 0.5)
    setPicked(next)
    const name = `Class of ${next}`
    const titles = legacyHeadline(classLegacy(next, records))
    // Wait out quick taps, so only the class they stop on is read.
    window.clearTimeout(sayLater.current)
    sayLater.current = window.setTimeout(() => setSaid(titles ? `${name}, ${titles}` : name), 600)
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next))
    } catch {
      // Private windows can refuse storage; the pick still works for this visit.
    }
  }

  return (
    <section id="find-your-class" className="fd-band fd-band--wall class-finder" aria-labelledby="class-finder-title">
      <div className="fd-wrap class-finder-grid">
        <div className="class-finder-head">
          <Heading id="class-finder-title" className="fd-h2">Find your class</Heading>
          <p className="fd-lead">Pick your year and take the shot.</p>
        </div>
        {/* The banner is a drawing, so a pick is read out once, here. */}
        <p className="sr-only" role="status">{said}</p>
        <div className={photo ? 'class-finder-side' : 'class-finder-side class-finder-side--floor'}>
          <div className="class-finder-stage" ref={stageBox}><ShotStage ref={stage} legacy={legacy} /></div>
          {photo && (
            <figure className="class-finder-photo" key={photo.url}>
              <Photo url={photo.url} ratio="3 / 2" sizes="(min-width: 900px) 34vw, 92vw" credit={photo.credit} />
            </figure>
          )}
          {!photo && <StageFloor />}
        </div>
        <div className="class-finder-floor"><YearPicker year={year} lastYear={lastYear} onPick={pick} /></div>
        <div className="class-finder-facts">
          <div>
            <h3 className="fd-h3">Class of {year}</h3>
            <LegacyHeadline legacy={legacy} />
            {!picked && hostYear === year && <p className="legacy-host">{hostNote}</p>}
          </div>
          <LegacyFacts legacy={legacy} />
          <Link className="fd-btn" to={`/classes/${legacy.key}`}>Open the class page <IconArrowRight size={16} /></Link>
          <ShareBanner legacy={legacy} />
        </div>
      </div>
    </section>
  )
}
