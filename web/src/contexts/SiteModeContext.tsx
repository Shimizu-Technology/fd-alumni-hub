import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useBackendAvailabilityContext } from '../hooks/useBackendAvailability'
import { api } from '../lib/api'
import { askedAfter, connectionBreaks, isFromServer, watchConnection } from '../lib/savedCopy'
import { offlineSiteMode, type SiteMode } from '../lib/siteMode'
import type { TournamentAlert } from '../lib/types'

type Payload = { siteMode: SiteMode; alerts?: TournamentAlert[] }

const SiteModeContext = createContext({
  siteMode: offlineSiteMode,
  siteModeResolved: false,
  siteModeReady: true,
  /** The last answer about the season is a saved copy, or the last try failed. */
  siteModeStale: false,
  /** When the last answer about the season came. */
  siteModeAt: 0,
  /** The layout already says the server can’t be reached. */
  serverDown: false,
  alerts: [] as TournamentAlert[],
  acceptSiteMode: (_payload: Payload) => {},
  homeAlertsInline: false,
  setHomeAlertsInline: (_inline: boolean) => {},
})

export function SiteModeProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { status } = useBackendAvailabilityContext()
  const [resolved, setResolved] = useState<SiteMode | null>(null)
  const [failed, setFailed] = useState(false)
  const [accepted, setAccepted] = useState<Payload | null>(null)
  const [acceptedAt, setAcceptedAt] = useState(0)
  const [siteModeAt, setSiteModeAt] = useState(0)
  const [asking, setAsking] = useState(false)
  const breaks = useSyncExternalStore(watchConnection, connectionBreaks, connectionBreaks)
  const stale = failed || Boolean(accepted && ((acceptedAt !== breaks && !asking) || !isFromServer(accepted)))
  const staleRef = useRef(stale)
  staleRef.current = stale
  const [settled, setSettled] = useState(false)
  const [alerts, setAlerts] = useState<TournamentAlert[]>([])
  const [homeAlertsInline, setHomeAlertsInline] = useState(false)
  const acceptSiteMode = useCallback((payload: Payload) => {
    const { siteMode, alerts } = payload
    setFailed(false)
    setAccepted(payload)
    setSiteModeAt(Date.now())
    // An answer that was already on its way when the connection broke is as old as the question.
    setAcceptedAt(askedAfter(payload))
    if (siteMode) setResolved(siteMode)
    if (alerts) setAlerts(alerts)
    setSettled(true)
  }, [])

  const backendUnavailable = status === 'unavailable'
  const needsSiteMode = pathname !== '/' && !resolved

  useEffect(() => {
    if (!backendUnavailable) return
    setSettled(true)
    setFailed(true)
  }, [backendUnavailable])

  useEffect(() => {
    if (backendUnavailable || !needsSiteMode) return

    let active = true
    const fallbackTimer = window.setTimeout(() => {
      if (active) setSettled(true)
    }, 3000)

    api.publicSiteMode()
      .then((payload) => {
        window.clearTimeout(fallbackTimer)
        if (active) acceptSiteMode(payload)
      })
      .catch(() => {
        window.clearTimeout(fallbackTimer)
        if (active) setSettled(true)
      })
    return () => {
      active = false
      window.clearTimeout(fallbackTimer)
    }
  }, [acceptSiteMode, backendUnavailable, needsSiteMode])

  useEffect(() => {
    if (status !== 'available') return

    let active = true
    const refresh = () => {
      if (document.visibilityState === 'hidden') return
      setAsking(true)
      api.publicSiteMode().then((payload) => {
        if (active) acceptSiteMode(payload)
      }).catch(() => { if (active) setFailed(true) }).finally(() => setAsking(false))
    }
    // Every page load fires pageshow too. Only a page the phone had put away needs a new answer.
    const reopened = (event: PageTransitionEvent) => { if (event.persisted) refresh() }
    if (staleRef.current) refresh()
    const interval = window.setInterval(refresh, 45_000)
    const workers = navigator.serviceWorker?.controller ? navigator.serviceWorker : null
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('pageshow', reopened)
    workers?.addEventListener?.('controllerchange', refresh)
    return () => {
      active = false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
      window.removeEventListener('pageshow', reopened)
      workers?.removeEventListener?.('controllerchange', refresh)
    }
  }, [acceptSiteMode, status])

  const siteModeReady = pathname === '/' || status === 'unavailable' || settled || Boolean(resolved)

  return (
    <SiteModeContext.Provider value={{ siteMode: resolved || offlineSiteMode, siteModeResolved: Boolean(resolved), siteModeReady, siteModeStale: stale, siteModeAt, serverDown: backendUnavailable, alerts, acceptSiteMode, homeAlertsInline, setHomeAlertsInline }}>
      {children}
    </SiteModeContext.Provider>
  )
}

export function useSiteMode() {
  return useContext(SiteModeContext)
}
