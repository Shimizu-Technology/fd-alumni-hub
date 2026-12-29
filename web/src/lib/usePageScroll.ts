import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

const GIVE_UP_MS = 4_000

/** "#50%" isn't valid encoding. A link like that opens the page at its top. */
function sectionId(hash: string) {
  const raw = hash.slice(1)
  try { return decodeURIComponent(raw) } catch { return raw }
}

/**
 * A new page opens at its top, a link to a section lands on it, and Back returns
 * to where the visitor was. Pages fill in after they open, so a spot further down
 * is tried again as the page grows, until it is reached or the visitor scrolls.
 */
export function usePageScroll() {
  const { key, pathname, hash } = useLocation()
  const back = useNavigationType() === 'POP'
  const spots = useRef(new Map<string, number>())
  const current = useRef(key)
  const settling = useRef(false)
  const shown = useRef<string | null>(null)

  useEffect(() => {
    const remember = () => { if (!settling.current) spots.current.set(current.current, window.scrollY) }
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [])

  useLayoutEffect(() => {
    const first = shown.current === null
    const samePage = shown.current === pathname
    shown.current = pathname
    current.current = key
    // The browser handles links within a page and the spot after a reload.
    if (samePage || (first && !hash)) return undefined

    const spot = back && !first ? spots.current.get(key) ?? 0 : null
    const reach = () => {
      if (spot === null && hash) {
        const section = document.getElementById(sectionId(hash))
        section?.scrollIntoView({ block: 'start' })
        return Boolean(section)
      }
      window.scrollTo(0, spot ?? 0)
      return Math.abs(window.scrollY - (spot ?? 0)) < 2
    }
    if (document.activeElement === document.body && !first) document.getElementById('main-content')?.focus({ preventScroll: true })
    if (reach() || typeof ResizeObserver === 'undefined') return undefined

    settling.current = true
    const watcher = new ResizeObserver(() => { if (reach()) stop() })
    const giveUp = window.setTimeout(stop, GIVE_UP_MS)
    const hands = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
    function stop() {
      settling.current = false
      watcher.disconnect()
      window.clearTimeout(giveUp)
      hands.forEach((name) => window.removeEventListener(name, stop))
    }
    hands.forEach((name) => window.addEventListener(name, stop, { passive: true }))
    watcher.observe(document.body)
    return stop
  }, [key, pathname, hash, back])
}
