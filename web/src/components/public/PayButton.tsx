import { useEffect, useRef, useState, type ReactNode } from 'react'
import { leave } from '../../lib/leave'
import { IconExternal } from '../Icons'

/** Asks the server again, and answers with the address only if it is still open. */
export type PayCheck = () => Promise<string | null>

/**
 * A link that takes money. Organizers can close it while the page sits open, so
 * it has no address to follow until the server has just said it still stands.
 * When it doesn't, the page has already read the new state and says so.
 */
export function PayButton({ check, children, className = 'fd-btn' }: { check: PayCheck; children: ReactNode; className?: string }) {
  const [checking, setChecking] = useState(false)
  // Off the page means the visitor left, or the page stopped offering it. Either way, go nowhere.
  const here = useRef(false)
  useEffect(() => {
    here.current = true
    return () => { here.current = false }
  }, [])

  const go = async () => {
    if (checking) return
    setChecking(true)
    const href = await check().catch(() => null)
    if (!here.current) return
    setChecking(false)
    if (href) leave.to(href)
  }

  return (
    <button type="button" role="link" className={`${className} pay-button`} onClick={go} aria-busy={checking || undefined}>
      <span style={checking ? { visibility: 'hidden' } : undefined}>{children} <IconExternal size={16} /></span>
      {checking && <span className="pay-checking" role="status">Checking…</span>}
    </button>
  )
}

/** For the button that was just tapped and is gone. */
export const JustClosed = ({ show }: { show: boolean }) => (show ? <p className="just-closed" role="status">That closed while this page was open.</p> : null)
