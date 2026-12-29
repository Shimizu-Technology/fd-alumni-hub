import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { useMotionOk } from '../../hooks/useMotionOk'
import type { ClassLegacy } from '../../lib/classLegacy'
import { createShot, STAGE, type ShotEngine } from '../../lib/shot'
import { ClassBanner } from './ClassBanner'

export type ShotHandle = { shoot: (legacy: ClassLegacy, fromX: number) => void }

/**
 * The end wall of the gym. A pick pulls the old banner up, sends a ball at the
 * hoop, and hangs the new banner when it drops. Picking again mid-shot throws
 * another ball; the banner always ends on the latest class.
 */
export function ShotStage({ legacy, ref }: { legacy: ClassLegacy; ref?: Ref<ShotHandle> }) {
  const motionOk = useMotionOk()
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const engine = useRef<ShotEngine | null>(null)
  const latest = useRef(legacy.year)
  const [hung, setHung] = useState<ClassLegacy | null>(null)
  const [drops, setDrops] = useState(0)
  const waiting = hung !== null

  useEffect(() => {
    const node = canvas.current
    if (!node) return undefined
    // Motion was switched while a ball was in the air: it will never land, so hang the banner now.
    setHung(null)
    const shot = createShot(node)
    engine.current = shot
    if (!shot) return undefined
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => shot.resize())
    sizes?.observe(node)
    const views = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      shot.warm()
      views?.disconnect()
    }, { rootMargin: '400px' })
    if (motionOk) views?.observe(node)
    return () => {
      sizes?.disconnect()
      views?.disconnect()
      shot.destroy()
      engine.current = null
    }
  }, [motionOk])

  useImperativeHandle(ref, () => ({
    shoot(next, fromX) {
      latest.current = next.year
      if (!motionOk || !engine.current) return
      setHung((current) => current || legacy)
      engine.current.shoot(fromX, () => {
        if (latest.current !== next.year) return
        setHung(null)
        setDrops((count) => count + 1)
      })
    },
  }), [motionOk, legacy])

  const { width, height, rimX, rimY, rim } = STAGE
  const board = { x: rimX - 4 * rim, y: rimY - 4 * rim, w: 8 * rim, h: 4.67 * rim }
  return (
    <div className="shot-stage">
      <svg className="shot-wall" viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id="shot-light" cx={rimX} cy="40" r="330" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#fffaf0" /><stop offset="1" stopColor="#cfc2ae" /></radialGradient>
          <radialGradient id="shot-dark" cx={rimX} cy="215" r="260" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#3a2a2b" /><stop offset="1" stopColor="#140c0d" /></radialGradient>
        </defs>
        <path d="M0 0H440V196H0Z" fill="url(#shot-light)" />
        <path d={`M0 196H440V${height}H0Z`} fill="url(#shot-dark)" />
        <path d="M0 190H440V198H0Z" fill="#cdbfa9" />
        <path d="M0 0H440V16H0Z" fill="#4d0b1b" />
        <g stroke="#fbf7ef" strokeWidth="5"><path d={`M${rimX - 26} 0L${rimX - 14} ${board.y}M${rimX + 26} 0L${rimX + 14} ${board.y}`} /></g>
        <g stroke="#b9ad9a" strokeWidth="1.2"><path d={`M${rimX - 23.4} 0L${rimX - 11.4} ${board.y}M${rimX + 28.6} 0L${rimX + 16.6} ${board.y}`} /></g>
        <rect x={board.x} y={board.y} width={board.w} height={board.h} fill="#aebcc2" fillOpacity=".5" stroke="#fdfbf6" strokeWidth="6" />
        <rect x={board.x - 3.6} y={board.y - 3.6} width={board.w + 7.2} height={board.h + 7.2} fill="none" stroke="#9c8f7f" strokeWidth="1.2" />
        <path d={`M${board.x - 3} ${board.y + board.h + 3}H${board.x + board.w + 3}`} stroke="#7c1530" strokeWidth="7" />
        <rect x={rimX - 1.33 * rim} y={rimY - 2.25 * rim} width={2.67 * rim} height={2 * rim} fill="none" stroke="#fbf7ef" strokeWidth="4.5" />
        <path d={`M${rimX - 9} ${rimY - 5}H${rimX + 9}V${rimY + 12}H${rimX - 9}Z`} fill="#c2461f" />
      </svg>
      <div className={`stage-banner${waiting ? ' is-up' : ''}`}>
        <div key={drops} className={drops ? 'stage-banner-cloth is-dropping' : 'stage-banner-cloth'}><ClassBanner legacy={hung || legacy} /></div>
      </div>
      <canvas ref={canvas} className="shot-canvas" aria-hidden="true" />
    </div>
  )
}

/** On a wide screen the lane runs out from under the hoop to fill the column. */
export function StageFloor() {
  return (
    <svg className="stage-floor" viewBox="0 0 440 330" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
      <path d="M0 0H440V330H0Z" fill="#6f1430" />
      <path d="M92 6C70 90 -10 150 -60 176M440 60C450 90 470 120 500 140" fill="none" stroke="#f5b81c" strokeWidth="6" />
      <path d="M250 6L186 210H470L370 6" fill="#64112b" stroke="#f3ecdf" strokeWidth="6" />
      <path d="M186 210C170 300 480 330 476 210" fill="none" stroke="#f3ecdf" strokeWidth="6" />
      <path d="M0 4H440" stroke="#f3ecdf" strokeWidth="8" />
    </svg>
  )
}
