import { createContext, useContext, type ReactNode } from 'react'
import { readIsConfirmed, readIsCurrent, useRefresh, type AsyncState } from '../../lib/hooks'
import type { SaleLink } from '../../lib/openNow'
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
 */
export type PayCheck = { current: boolean; confirmed: boolean }

export function payCheck(page: Pick<AsyncState<unknown>, 'read' | 'loading'>, payload: unknown): PayCheck {
  return { current: readIsCurrent(page, payload), confirmed: readIsConfirmed(page, payload) }
}

// A page that doesn't say how fresh it is gets no payment links.
const Check = createContext<PayCheck>({ current: false, confirmed: false })
export const usePayCheck = () => useContext(Check)

export function PayLinks({ check, children }: { check: PayCheck; children: ReactNode }) {
  return <Check.Provider value={check}>{children}</Check.Provider>
}

const PAY_REFRESH_MS = 120_000

/**
 * Keeps a page current. While something on it is on offer it also reads every two
 * minutes, so a page left open notices when organizers close it.
 */
export function usePayRefresh(page: Pick<AsyncState<unknown>, 'loading' | 'read' | 'reload'>, offered: boolean) {
  useRefresh(page, offered ? PAY_REFRESH_MS : undefined)
}

/** A page of the organizers' own that may take money. */
export function OwnLink({ href, children, className = 'fd-btn' }: { href: string; children: ReactNode; className?: string }) {
  const { current, confirmed } = usePayCheck()
  if (confirmed) return <Out className={className} href={href}>{children}</Out>
  return current ? <a className={className} role="link" aria-disabled="true">{children} <IconExternal size={16} /></a> : null
}

/** The button a sale rule in lib/openNow came up with. */
export function SaleButton({ sale, className = sale.buy ? 'fd-btn' : 'fd-link' }: { sale: SaleLink; className?: string }) {
  const { confirmed } = usePayCheck()
  if (sale.own) return <OwnLink className={className} href={sale.href}>{sale.label}</OwnLink>
  if (confirmed || !sale.buy) return <Out className={className} href={sale.href}>{sale.label}</Out>
  return <Out className={className === 'fd-btn' ? 'fd-btn fd-btn--line' : className} href={sale.href}>View on HåfaPass</Out>
}

/** Where to get into a game. Its line stays empty while the server is asked, so a list of games doesn't move. `instead` is for a copy too old to ask from. */
export function TicketLink({ href, children, instead = null }: { href: string; children: ReactNode; instead?: ReactNode }) {
  const { current, confirmed } = usePayCheck()
  if (confirmed) return <Out href={href}>{children}</Out>
  return current ? <span className="fd-link is-blank" aria-hidden="true">{children} <IconExternal size={16} /></span> : instead
}
