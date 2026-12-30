import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { readFreshness, useRefresh, type AsyncState } from '../../lib/hooks'
import type { SaleLink } from '../../lib/openNow'
import { offerStands, PAY_FRESH_MS, payLink, type Freshness, type Offer, type Season } from '../../lib/payRule'
import { IconExternal } from '../Icons'
import { Out } from './kit'

/**
 * What a page knows about its own answer, for the rule in lib/payRule.
 *
 * Whatever shows an offer or a price also calls `keep`. While one is on the page
 * it reads again before the answer is two minutes old. One that appears on an
 * older answer, in a tab or a day just opened, makes it read at once.
 */
export type PayCheck = {
  freshness: Freshness
  /** The tournament the site is on. Undefined while the server hasn’t said. `freshness` covers this answer too. */
  selling?: Season
  /** The tournament this page's games belong to. */
  season?: Season
  keep?: () => () => void
}

// Early enough for the next answer to arrive before this one is too old.
const PAY_REFRESH_MS = PAY_FRESH_MS - 30_000

/** Call it before the page's early returns, so a page that didn't load still reads again after a reconnect. `every` is for pages with a pace of their own. */
export function usePayLinks(page: Pick<AsyncState<unknown>, 'loading' | 'read' | 'reload'>, payload: unknown, { every = Infinity, season, selling }: { every?: number; season?: Season; selling?: Season } = {}): PayCheck {
  const { siteMode, siteModeResolved, siteModeAt = 0, siteModeStale } = useSiteMode()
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
  const pace = Math.min(every, showing ? PAY_REFRESH_MS : Infinity)
  useRefresh(page, Number.isFinite(pace) ? pace : undefined)

  // Home's own answer says which tournament the site is on. Everywhere else the layout asks, and its answer ages the same way.
  // When the layout has heard of another one since Home was read, nothing on Home sells until it has read again.
  const site = siteModeResolved ? siteMode.tournament : undefined
  const overruled = Boolean(selling !== undefined && site !== undefined && page.read && siteModeAt > page.read.at && site?.id !== selling?.id)
  const own = selling !== undefined && !overruled
  const { reload } = page
  useEffect(() => { if (overruled) void reload() }, [overruled, reload])

  // Drawn again the moment the answer gets too old, even if nothing else happens.
  const [, draw] = useState(0)
  const from = page.read && (own ? page.read.from : Math.min(page.read.from, siteModeAt))
  useEffect(() => {
    if (from === null) return undefined
    const timer = window.setTimeout(() => draw((count) => count + 1), Math.max(0, from + PAY_FRESH_MS - Date.now()))
    return () => window.clearTimeout(timer)
  }, [from])

  const answered = readFreshness(page, payload, PAY_FRESH_MS)
  const layout: Freshness = siteModeStale ? 'old' : Date.now() - siteModeAt < PAY_FRESH_MS ? 'fresh' : 'asking'
  return { freshness: own || answered !== 'fresh' ? answered : layout, selling: overruled ? null : own ? selling : site, season, keep }
}

// A page that doesn't say how fresh it is gets no payment links.
const Check = createContext<PayCheck>({ freshness: 'old' })
export const usePayCheck = () => useContext(Check)

export function PayLinks({ check, children }: { check: PayCheck; children: ReactNode }) {
  return <Check.Provider value={check}>{children}</Check.Provider>
}

/**
 * Keeps the page reading while this is on it. `when` must not depend on the
 * answer being fresh: after a failed read the page has to go on asking.
 */
export function useKeepChecking(when: boolean) {
  const { keep } = usePayCheck()
  useEffect(() => (when && keep ? keep() : undefined), [when, keep])
}

/** The same, for a page that shows a price itself. */
export function KeepChecking({ when }: { when: boolean }) {
  useKeepChecking(when)
  return null
}

/** The rule's answer for one offer here and now. Every link goes through this. */
export function usePayLink(offer: Offer | null | undefined) {
  const check = usePayCheck()
  // By its own tournament: when the site moves on to another one, the page still has to read what that one sells.
  useKeepChecking(offerStands(offer, offer?.season))
  return payLink(offer, check)
}

/** A button that may take money. It keeps its place, without an address, while the server is asked. */
export function PayButton({ offer, children, checking = children, className = 'fd-btn' }: { offer: Offer | null; children: ReactNode; checking?: ReactNode; className?: string }) {
  const state = usePayLink(offer)
  if (state === 'link') return <Out className={className} href={offer!.href!}>{children}</Out>
  return state === 'checking' ? <a className={className} role="link" aria-disabled="true">{checking} <IconExternal size={16} /></a> : null
}

/** The button a sale rule in lib/openNow came up with. */
export function SaleButton({ sale, className }: { sale: SaleLink | null; className?: string }) {
  return sale && <PayButton offer={sale} className={className} checking={sale.buy ? 'Checking tickets' : sale.label}>{sale.label}</PayButton>
}

/** Where to get into a game. `instead` is what stays when there is no link. */
export function TicketLink({ offer, children, instead = null }: { offer: Offer | null; children: ReactNode; instead?: ReactNode }) {
  const state = usePayLink(offer)
  if (state === 'link') return <Out href={offer!.href!}>{children}</Out>
  return state === 'checking' ? <span className="fd-link is-checking">Checking tickets</span> : instead
}
