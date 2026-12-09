import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import {
  IconCalendar,
  IconChart,
  IconClose,
  IconHome,
  IconMenu,
  IconShield,
  IconTicket,
} from './Icons'
import { externalHref } from '../lib/urls'
import type { SiteMode, SiteSection } from '../lib/siteMode'
import { SiteModeProvider, useSiteMode } from '../contexts/SiteModeContext'
import { useBackendAvailabilityContext } from '../hooks/useBackendAvailability'

const publicMenuId = 'fd-public-mobile-menu'
const menuFocusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

type PublicNavItem = {
  to: string
  label: string
  section?: SiteSection
  alwaysVisible?: boolean
  hideInFundraising?: boolean
  requiresScheduleOrTonight?: boolean
}

const navItems: PublicNavItem[] = [
  { to: '/', label: 'Home', alwaysVisible: true },
  { to: '/host-year', label: 'Fundraisers', section: 'fundraisers', hideInFundraising: true },
  { to: '/today', label: 'Today', section: 'tonight' },
  { to: '/schedule', label: 'Schedule', section: 'schedule' },
  { to: '/teams', label: 'Teams', section: 'teams' },
  { to: '/bracket', label: 'Bracket', section: 'bracket' },
  { to: '/standings', label: 'Standings', section: 'standings' },
  { to: '/tickets', label: 'Tickets', section: 'tickets' },
  { to: '/watch', label: 'Watch', requiresScheduleOrTonight: true },
  { to: '/history', label: 'History', alwaysVisible: true },
  { to: '/gallery', label: 'Gallery', alwaysVisible: true },
  { to: '/news', label: 'News', alwaysVisible: true },
  { to: '/sponsors', label: 'Sponsors', alwaysVisible: true },
  { to: '/info', label: 'Info', alwaysVisible: true },
]

const inSeasonPaths = new Set(['/today', '/schedule', '/teams', '/standings', '/bracket', '/watch'])

function isFundraisingUnpublished(siteMode: SiteMode): boolean {
  return siteMode.mode === 'fundraising' && !siteMode.schedulePublished
}

function activeNavItemsForMode(siteMode: SiteMode): PublicNavItem[] {
  const hideInSeason = isFundraisingUnpublished(siteMode)
  const primaryPaths = new Set(siteMode.navItems.map((item) => item.to))
  return navItems.filter((item) => {
    if (hideInSeason && inSeasonPaths.has(item.to)) return false
    if (primaryPaths.has(item.to)) return true
    if (item.hideInFundraising && siteMode.mode === 'fundraising') return false
    if (item.alwaysVisible) return true
    if (item.requiresScheduleOrTonight) return Boolean(siteMode.sections.schedule || siteMode.sections.tonight)
    if (item.section) return Boolean(siteMode.sections[item.section])
    return false
  })
}

const bottomIcons = { '/': IconHome, '/today': IconCalendar, '/schedule': IconCalendar, '/tickets': IconTicket, '/history': IconChart, '/sponsors': IconShield }

export function PublicLayout() {
  return <SiteModeProvider><PublicShell /></SiteModeProvider>
}

function PublicShell() {
  const [open, setOpen] = useState(false)
  const { siteMode, siteModeResolved, siteModeReady, alerts, homeAlertsInline } = useSiteMode()
  const location = useLocation()
  const backend = useBackendAvailabilityContext()
  const visibleAlerts = siteMode.mode === 'tournament_recap'
    ? alerts.filter((alert) => alert.severity === 'urgent' && Boolean(alert.tournamentId) && alert.tournamentId !== siteMode.tournament?.id)
    : alerts
  const showLayoutAlerts = location.pathname !== '/' ? siteModeReady : (siteModeResolved && !homeAlertsInline)
  const waitingForInnerSiteMode = location.pathname !== '/' && !siteModeReady
  const closeButtonRef = useRef<HTMLButtonElement | null>(null)
  const menuPanelRef = useRef<HTMLDivElement | null>(null)
  const hideInSeason = isFundraisingUnpublished(siteMode)
  const desktopNavItems = siteMode.navItems.filter((item) => !(hideInSeason && inSeasonPaths.has(item.to)))
  const bottomNavItems = siteMode.mobileBottomNav.filter((item) => item.to !== null && !(hideInSeason && inSeasonPaths.has(item.to)))
  const visibleMenuItems = activeNavItemsForMode(siteMode)
  const secondaryFooterItems = visibleMenuItems.filter(({ to }) => !desktopNavItems.some((item) => item.to === to))

  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  const visibleMenuKey = visibleMenuItems.map((item) => item.to).join(',')
  const prevMenuKeyRef = useRef(visibleMenuKey)

  useEffect(() => {
    if (!open || typeof document === 'undefined') return

    const previousOverflow = document.body.style.overflow
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus({ preventScroll: true }), 0)
    const focusableElements = () => Array.from(menuPanelRef.current?.querySelectorAll<HTMLElement>(menuFocusableSelector) || [])

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        return
      }

      if (event.key !== 'Tab') return

      const focusable = focusableElements()
      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (!first || !last) {
        event.preventDefault()
        menuPanelRef.current?.focus({ preventScroll: true })
        return
      }

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus({ preventScroll: true })
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus({ preventScroll: true })
      }
    }

    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      window.clearTimeout(focusTimer)
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus({ preventScroll: true })
    }
  }, [open])

  useEffect(() => {
    const changed = prevMenuKeyRef.current !== visibleMenuKey
    prevMenuKeyRef.current = visibleMenuKey
    if (!changed || !open || typeof document === 'undefined') return
    if (menuPanelRef.current && !menuPanelRef.current.contains(document.activeElement)) {
      closeButtonRef.current?.focus({ preventScroll: true })
    }
  }, [open, visibleMenuKey])

  const moreActive = open || !bottomNavItems.some(({ to }) => to === location.pathname || (to !== '/' && location.pathname.startsWith(`${to}/`)))

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="site-header">
        <NavLink to="/" className="brand public-brand" aria-label="FD Alumni Basketball Hub" onClick={() => setOpen(false)}>
          <span className="brand-crest" aria-hidden="true"><img src="/brand/fd-crest.png" alt="" /></span>
          <span>
            <strong className="brand-wordmark">
              <span className="brand-wordmark-full">FD Alumni Basketball Hub</span>
              <span className="brand-wordmark-short" aria-hidden="true">FD Alumni Hub</span>
            </strong>
            <small>Central Tournament Hub</small>
          </span>
        </NavLink>
        <nav className="desktop-nav" aria-label="Primary navigation">
          {desktopNavItems.map((item) => <NavLink key={item.to} to={item.to} end={item.to === '/'}>{item.label}</NavLink>)}
        </nav>
      </header>

      {open && (
        <div className="mobile-menu" role="presentation">
          <button className="mobile-menu-backdrop" type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setOpen(false)} />
          <div ref={menuPanelRef} id={publicMenuId} className="mobile-menu-panel" role="dialog" aria-modal="true" aria-label="Site menu" tabIndex={-1}>
            <div className="mobile-menu-head">
              <span className="brand-crest" aria-hidden="true"><img src="/brand/fd-crest.png" alt="" /></span>
              <span><strong>FD Alumni Basketball Hub</strong><small>Central Tournament Hub</small></span>
              <button ref={closeButtonRef} className="icon-button" type="button" aria-label="Close menu" onClick={() => setOpen(false)}><IconClose /></button>
            </div>
            <nav className="mobile-menu-links" aria-label="Full menu navigation">
              {visibleMenuItems.map((item) => <NavLink key={item.to} to={item.to} end={item.to === '/'} onClick={() => setOpen(false)}>{item.label}</NavLink>)}
            </nav>
            <NavLink className="mobile-admin-link" to="/admin" onClick={() => setOpen(false)}><IconShield size={16} /> Organizer sign in</NavLink>
          </div>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="site-main">
        {backend.isUnavailable && (
          <div className="api-status-banner" role="status">
            <div>
              <strong>Live tournament services are currently paused or unreachable.</strong>
              <span>Historical champions and tournament info remain available while live schedules and scores are offline.</span>
            </div>
            <button type="button" className="btn secondary small" onClick={() => void backend.retry()} disabled={backend.isChecking}>
              {backend.isChecking ? 'Checking…' : 'Retry connection'}
            </button>
          </div>
        )}
        {waitingForInnerSiteMode ? (
          <div key="shell-skeleton" className="page-stack page-shell-skeleton" role="status" aria-busy="true" aria-label="Loading page">
            <span className="sr-only">Loading page</span>
            <div className="home-skeleton-hero" aria-hidden="true">
              <span className="home-skeleton-bar home-skeleton-bar--eyebrow" />
              <span className="home-skeleton-bar home-skeleton-bar--title" />
              <span className="home-skeleton-bar home-skeleton-bar--line" />
            </div>
          </div>
        ) : (
          <div key="shell-content" className="site-main-body">
            {showLayoutAlerts && visibleAlerts.length > 0 && (
              <section className="tournament-alert-stack" aria-label="Tournament alerts">
                {visibleAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`tournament-alert-banner tournament-alert-banner--${alert.severity}`}
                    role={alert.severity === 'urgent' ? 'alert' : 'status'}
                  >
                    <span className="tournament-alert-pill">{alert.severity}</span>
                    <div className="tournament-alert-copy">
                      <strong>{alert.title}</strong>
                      <p>{alert.message}</p>
                    </div>
                  </div>
                ))}
              </section>
            )}
            <Outlet />
          </div>
        )}
      </main>

      <footer className="site-footer">
        <div>
          <strong>FD Alumni Basketball Hub</strong>
          <p>A central guide to schedule, standings, tickets, streams, tournament info, coverage, sponsors, and tournament history.</p>
          <p className="site-credit">Built by <a href={externalHref('https://shimizu-technology.com') || undefined} target="_blank" rel="noreferrer">Shimizu Technology</a>.</p>
        </div>
        <nav className="footer-links" aria-label="More tournament pages">
          {secondaryFooterItems.map(({ to, label }) => <NavLink key={to} to={to}>{label}</NavLink>)}
        </nav>
        <div className="footer-links" aria-label="Tournament and partner links">
          <NavLink to="/admin">Organizer sign in</NavLink>
          <a href={externalHref('https://fatherduenas.com/') || undefined} target="_blank" rel="noreferrer">Father Duenas</a>
          <NavLink to="/tickets">HåfaPass Tickets</NavLink>
          <a href={externalHref(import.meta.env.VITE_CLUTCH_URL || 'https://www.clutchguam.com') || undefined} target="_blank" rel="noreferrer">Clutch</a>
          <a href={externalHref('https://guamsportsnetwork.com/') || undefined} target="_blank" rel="noreferrer">GSPN</a>
        </div>
      </footer>

      <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
        {bottomNavItems.map((item) => {
          const Icon = bottomIcons[item.to as keyof typeof bottomIcons] || IconChart
          return (
            <NavLink
              key={item.to}
              to={item.to!}
              end={item.to === '/'}
              className={({ isActive }) => `mobile-bottom-nav-item${isActive ? ' active' : ''}`}
              onClick={() => setOpen(false)}
            >
              <Icon size={20} className="mobile-bottom-nav-icon" />
              <span>{item.label}</span>
            </NavLink>
          )
        })}
        <button
          type="button"
          className={`mobile-bottom-nav-item${moreActive ? ' active' : ''}`}
          aria-label={open ? 'Close more menu' : 'Open more menu'}
          aria-expanded={open}
          aria-controls={publicMenuId}
          onClick={() => setOpen((value) => !value)}
        >
          <IconMenu size={20} className="mobile-bottom-nav-icon" />
          <span>More</span>
        </button>
      </nav>
    </div>
  )
}
