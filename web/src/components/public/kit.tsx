import { CenterCourt } from './Court'
import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useShownChip } from '../../lib/useShownChip'
import { IconArrowRight, IconExternal } from '../Icons'
import type { SaleLink } from '../../lib/openNow'

type Tone = 'wall' | 'paint' | 'floor' | 'night'

/** A full-width section. Tones alternate down a page so light and dark trade off. */
export function Band({ tone, title, lead, action, children, className = '', id, tight = false, behind }: {
  /** A large drawing behind the content. */
  behind?: ReactNode
  tone: Tone
  title?: ReactNode
  lead?: ReactNode
  action?: ReactNode
  children?: ReactNode
  className?: string
  id?: string
  tight?: boolean
}) {
  const headingId = useId()
  return (
    <section id={id} className={`fd-band fd-band--${tone}${tight ? ' fd-band--tight' : ''} ${className}`} aria-labelledby={title ? headingId : undefined}>
      {behind}
      <div className="fd-wrap">
        {title && (
          <header className="fd-band-head">
            <h2 id={headingId} className="fd-h2">{title}</h2>
            {lead && <p className="fd-lead">{lead}</p>}
          </header>
        )}
        {children}
        {action && <div className="fd-band-action">{action}</div>}
      </div>
    </section>
  )
}

/** The top of every page but Home: maroon floor, one headline, one line of help. */
export function PageTop({ title, lead, back, actions, media, children }: {
  title: ReactNode
  lead?: ReactNode
  back?: { to: string; label: string }
  actions?: ReactNode
  media?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className={`page-top fd-band--floor${media ? ' page-top--media' : ''}`}>
      {!media && <CenterCourt className="page-top-court" line="#7d1e3e" floor="#6f1430" />}
      <div className="fd-wrap page-top-grid">
        <div className="page-top-copy">
          {back && <Link className="page-top-back" to={back.to}><IconArrowRight size={16} /> {back.label}</Link>}
          <h1 className="fd-h1">{title}</h1>
          {lead && <p className="fd-lead">{lead}</p>}
          {children}
          {actions && <div className="fd-actions">{actions}</div>}
        </div>
        {media && <div className="page-top-media">{media}</div>}
      </div>
    </header>
  )
}

/** One scrolling row of choices, at least 44px tall. */
export function Chips<T extends string | number | null>({ label, options, value, onChange }: {
  label: string
  options: { value: T; label: ReactNode; name?: string }[]
  value: T
  onChange: (value: T) => void
}) {
  const row = useShownChip<HTMLDivElement>(value, options.length)
  return (
    <div ref={row} className="chips" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={String(option.value)} type="button" aria-pressed={option.value === value} aria-label={option.name}
          onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="fd-empty">
      <h2 className="fd-h3">{title}</h2>
      {children && <p>{children}</p>}
      {action && <div className="fd-actions">{action}</div>}
    </div>
  )
}

/**
 * Days in one sliding row that keeps the chosen one in the middle. A wide
 * screen can't be swiped, so it also gets a step back and forward.
 */
export function DayPicker({ label, options, value, onChange }: {
  label: string
  options: { value: string; label: ReactNode; name?: string }[]
  value: string
  onChange: (value: string) => void
}) {
  const at = options.findIndex((option) => option.value === value)
  const step = (offset: number, name: string) => {
    const next = options[at + offset]
    return <button type="button" className={`day-step${offset < 0 ? ' day-step--back' : ''}`} aria-label={name} disabled={at < 0 || !next} onClick={() => next && onChange(next.value)}><IconArrowRight size={22} /></button>
  }
  return (
    <div className="day-picker">
      {step(-1, 'Earlier day')}
      <Chips label={label} value={value} onChange={onChange} options={options} />
      {step(1, 'Later day')}
    </div>
  )
}

/** Something failed to load. Always says what still works or how to try again. */
export function Trouble({ title, children, onRetry, action }: { title: string; children?: ReactNode; onRetry?: () => void; action?: ReactNode }) {
  return (
    <div className="fd-empty fd-empty--trouble" role="status">
      <h2 className="fd-h3">{title}</h2>
      {children && <p>{children}</p>}
      <div className="fd-actions">
        {onRetry && <button type="button" className="fd-btn" onClick={() => onRetry()}>Try again</button>}
        {action}
      </div>
    </div>
  )
}

export function Loading({ label }: { label: string }) {
  return <div className="fd-loading" role="status" aria-busy="true"><span className="fd-loading-ball" aria-hidden="true" /><p>{label}</p></div>
}

/** A plain strip that says the page kept its last good copy. */
export function StaleNote({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return <p className="stale-note" role="status"><span>{children}</span> <button type="button" className="fd-link" onClick={() => onRetry()}>Try again</button></p>
}

export function More({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="fd-link" to={to}>{children} <IconArrowRight size={16} /></Link>
}

export function Out({ href, children, className = 'fd-link' }: { href: string; children: ReactNode; className?: string }) {
  return <a className={className} href={href} target="_blank" rel="noreferrer">{children} <IconExternal size={16} /></a>
}

/**
 * A page of the organizers' own that may take money. It keeps its place but has
 * no address while the page is asking the server whether it is still open.
 */
export function OwnLink({ href, ready, children, className = 'fd-btn' }: { href: string; ready: boolean; children: ReactNode; className?: string }) {
  return ready ? <Out className={className} href={href}>{children}</Out> : <a className={className} role="link" aria-disabled="true">{children} <IconExternal size={16} /></a>
}

/** The button a sale rule came up with. */
export function SaleButton({ sale, ready, className = sale.buy ? 'fd-btn' : 'fd-link' }: { sale: SaleLink; ready: boolean; className?: string }) {
  return sale.own ? <OwnLink className={className} href={sale.href} ready={ready}>{sale.label}</OwnLink> : <Out className={className} href={sale.href}>{sale.label}</Out>
}

export function Prose({ children }: { children: string }) {
  return <>{children.split(/\n{2,}/).map((block, index) => {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean)
    if (lines.length && lines.every((line) => /^[•*-]\s+/.test(line))) {
      return <ul key={index} className="fd-bullets">{lines.map((line) => <li key={line}>{line.replace(/^[•*-]\s+/, '')}</li>)}</ul>
    }
    return <p key={index} className="fd-prose">{block}</p>
  })}</>
}
