import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { readIsConfirmed, readIsCurrent, useRefresh, type AsyncState } from '../../lib/hooks'
import type { SaleLink } from '../../lib/openNow'
import type { Tournament } from '../../lib/types'
import { IconExternal } from '../Icons'
import { Out } from './kit'

/**
 * The one rule for every link to pay or to get a ticket.
 *
 * `confirmed`: the server has said this since the connection last broke, so an
 * address typed in by an organizer can open, and we can say "on sale", a price
 * or "buy". `current`: it did say so, and is being asked again. Links keep their
 * place then, without an address. Neither: a saved copy or a failed refresh, and
 * those links leave the page. A HåfaPass listing always opens, because HåfaPass
 * says itself what is on sale, but until we are sure the link claims nothing.
 *
 * Whatever shows such a link or a price also calls `keep`, and the page reads
 * again every two minutes for as long as it is there. So a page left open
 * notices a change without each page having to work out what it has on offer.
 */
export type PayCheck = {
  current: boolean
  confirmed: boolean
  /** The tournament this page's games belong to. Tickets end with it. */
  season?: Season
  keep?: () => () => void
}
type Season = Pick<Tournament, 'status' | 'startDate' | 'endDate'> | null

const PAY_REFRESH_MS = 120_000

/** Call it before the page's early returns, so a page that didn't load still reads again after a reconnect. `every` is for pages with a pace of their own. */
export function usePayLinks(page: Pick<AsyncState<unknown>, 'loading' | 'read' | 'reload'>, payload: unknown, { every, season }: { every?: number; season?: Season } = {}): PayCheck {
  const shown = useRef(0)
  const [showing, setShowing] = useState(false)
  const keep = useCallback(() => {
    shown.current += 1
    setShowing(true)
    return () => {
      shown.current -= 1
      setShowing(shown.current > 0)
    }
  }, [])
  useRefresh(page, every ?? (showing ? PAY_REFRESH_MS : undefined))
  return { current: readIsCurrent(page, payload), confirmed: readIsConfirmed(page, payload), season, keep }
}

// A page that doesn't say how fresh it is gets no payment links.
const Check = createContext<PayCheck>({ current: false, confirmed: false })
export const usePayCheck = () => useContext(Check)

export function PayLinks({ check, children }: { check: PayCheck; children: ReactNode }) {
  return <Check.Provider value={check}>{children}</Check.Provider>
}

/**
 * Keeps the page reading while this is on it. `when` must not depend on the
 * answer being fresh: after a failed read the page has to go on asking.
 */
export function useKeepChecking(when = true) {
  const { keep } = usePayCheck()
  useEffect(() => (when && keep ? keep() : undefined), [when, keep])
}

/** The same, for a page that shows a price itself. */
export function KeepChecking({ when }: { when: boolean }) {
  useKeepChecking(when)
  return null
}

/** A page of the organizers' own that may take money. */
export function OwnLink({ href, children, className = 'fd-btn' }: { href: string; children: ReactNode; className?: string }) {
  useKeepChecking()
  const { current, confirmed } = usePayCheck()
  if (confirmed) return <Out className={className} href={href}>{children}</Out>
  return current ? <a className={className} role="link" aria-disabled="true">{children} <IconExternal size={16} /></a> : null
}

/** The button a sale rule in lib/openNow came up with. HåfaPass's own page needs no checking, only what we say about it. */
export function SaleButton({ sale, className = sale.buy ? 'fd-btn' : 'fd-link' }: { sale: SaleLink; className?: string }) {
  const { confirmed } = usePayCheck()
  useKeepChecking(sale.buy)
  if (sale.own) return <OwnLink className={className} href={sale.href}>{sale.label}</OwnLink>
  if (confirmed || !sale.buy) return <Out className={className} href={sale.href}>{sale.label}</Out>
  return <Out className={className === 'fd-btn' ? 'fd-btn fd-btn--line' : className} href={sale.href}>View on HåfaPass</Out>
}

/** Where to get into a game. Its line stays empty while the server is asked, so a list of games doesn't move. `instead` is for a copy too old to ask from. */
export function TicketLink({ href, children, instead = null }: { href: string; children: ReactNode; instead?: ReactNode }) {
  const { current, confirmed } = usePayCheck()
  useKeepChecking()
  if (confirmed) return <Out href={href}>{children}</Out>
  return current ? <span className="fd-link is-blank" aria-hidden="true">{children} <IconExternal size={16} /></span> : instead
}
