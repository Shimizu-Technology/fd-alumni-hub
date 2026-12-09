import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useBackendAvailabilityContext } from '../hooks/useBackendAvailability'
import { api } from '../lib/api'
import { offlineSiteMode, type SiteMode } from '../lib/siteMode'
import type { TournamentAlert } from '../lib/types'

type Payload = { siteMode: SiteMode; alerts?: TournamentAlert[] }

const SiteModeContext = createContext({
  siteMode: offlineSiteMode,
  siteModeResolved: false,
  siteModeReady: true,
  alerts: [] as TournamentAlert[],
  acceptSiteMode: (_payload: Payload) => {},
  homeAlertsInline: false,
  setHomeAlertsInline: (_inline: boolean) => {},
})

export function SiteModeProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { status } = useBackendAvailabilityContext()
  const [resolved, setResolved] = useState<SiteMode | null>(null)
  const [settled, setSettled] = useState(false)
  const [alerts, setAlerts] = useState<TournamentAlert[]>([])
  const [homeAlertsInline, setHomeAlertsInline] = useState(false)
  const acceptSiteMode = useCallback(({ siteMode, alerts }: Payload) => {
    if (siteMode) setResolved(siteMode)
    if (alerts) setAlerts(alerts)
    setSettled(true)
  }, [])

  const backendUnavailable = status === 'unavailable'
  const needsSiteMode = pathname !== '/' && !resolved

  useEffect(() => {
    if (backendUnavailable) setSettled(true)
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
      api.publicSiteMode().then((payload) => {
        if (active) acceptSiteMode(payload)
      }).catch(() => {})
    }
    const interval = window.setInterval(refresh, 45_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [acceptSiteMode, status])

  const siteModeReady = pathname === '/' || status === 'unavailable' || settled || Boolean(resolved)

  return (
    <SiteModeContext.Provider value={{ siteMode: resolved || offlineSiteMode, siteModeResolved: Boolean(resolved), siteModeReady, alerts, acceptSiteMode, homeAlertsInline, setHomeAlertsInline }}>
      {children}
    </SiteModeContext.Provider>
  )
}

export function useSiteMode() {
  return useContext(SiteModeContext)
}
