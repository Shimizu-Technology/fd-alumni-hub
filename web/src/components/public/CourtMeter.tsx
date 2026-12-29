import { useEffect, useRef, useState } from 'react'
import { useMotionOk } from '../../hooks/useMotionOk'
import { formatGuamDate } from '../../lib/datetime'
import type { HostCampaignMeter } from '../../lib/types'
import { CourtFloor } from './Court'

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

/**
 * The gym's own floor, painted from one baseline to the other as money comes in.
 * The figures are the API's own; the drawing only follows its percentage.
 */
export function CourtMeter({ meter }: { meter: Extract<HostCampaignMeter, { enabled: true }> }) {
  const motionOk = useMotionOk()
  const box = useRef<HTMLDivElement | null>(null)
  const [seen, setSeen] = useState(false)
  const painted = !motionOk || seen

  useEffect(() => {
    if (!motionOk || seen) return undefined
    const node = box.current
    if (!node || typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return undefined
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      setSeen(true)
    }, { threshold: 0.3 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [motionOk, seen])

  const raw = Number.isFinite(meter.percent) ? meter.percent : 0
  const percent = Math.min(100, Math.max(0, raw))
  const shown = meter.goalReached ? Math.round(percent) : Math.min(99, Math.round(percent))
  const filled = painted ? percent : 0
  const raised = dollars.format(meter.raisedCents / 100)
  const goal = dollars.format(meter.goalCents / 100)
  const extra = meter.raisedCents - meter.goalCents
  const remaining = dollars.format(Math.max(meter.goalCents - meter.raisedCents, 0) / 100)

  return (
    <div ref={box} className="court-meter">
      <p className="court-meter-total"><strong>{raised}</strong> <span>raised of {goal}</span></p>
      <div
        className="court-meter-floor"
        role="progressbar"
        aria-label="Fundraising goal progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={`Raised ${raised} of ${goal}`}
      >
        <CourtFloor className="court-floor" floor="#d8cdbd" line="#f1eadf" gold="#c9ba9f" />
        <div className="court-meter-window" style={{ transform: `translateX(${filled - 100}%)` }}>
          <div className="court-meter-paint" style={{ transform: `translateX(${100 - filled}%)` }}><CourtFloor className="court-floor" /></div>
        </div>
      </div>
      <p className="court-meter-note">
        <span>{meter.goalReached
          ? <><strong>The whole floor is painted.</strong> {extra > 0 ? `${dollars.format(extra / 100)} past the goal. ` : ''}Thank you to everyone who gave.</>
          : <><strong>{shown > 0 ? `${shown}% painted.` : percent > 0 ? 'Less than 1% painted.' : 'Nothing painted yet.'}</strong> {remaining} to go.</>}</span>
        {meter.updatedAt && <small>Updated {formatGuamDate(meter.updatedAt)}</small>}
      </p>
    </div>
  )
}
