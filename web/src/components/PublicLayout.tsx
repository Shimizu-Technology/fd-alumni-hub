import { CenterCourt } from './public/Court'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { IconClose, IconMenu } from './Icons'
import type { SiteLink, SiteMode, SiteSection } from '../lib/siteMode'
import { otherNight } from '../lib/datetime'
import { externalHref } from '../lib/urls'
import type { TournamentAlert } from '../lib/types'
import { usePageScroll } from '../lib/usePageScroll'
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

const classFinderPath = '/#find-your-class'

type PublicNavItem = {
  to: string
  label: string
  section?: SiteSection
  alwaysVisible?: boolean
  /** Listed before the season too. The page says plainly what isn't open yet. */
  inFundraising?: boolean
  requiresScheduleOrTonight?: boolean
}

const navItems: PublicNavItem[] = [
  { to: '/', label: 'Home', alwaysVisible: true },
  { to: classFinderPath, label: 'Find your class', alwaysVisible: true },
  { to: '/host-year', label: 'Fundraisers', section: 'fundraisers' },
  { to: '/today', label: 'Tonight', section: 'tonight' },
  { to: '/schedule', label: 'Schedule', section: 'schedule' },
  { to: '/teams', label: 'Teams', section: 'teams' },
  { to: '/bracket', label: 'Bracket', section: 'bracket' },
  { to: '/standings', label: 'Standings', section: 'standings' },
  { to: '/tickets', label: 'Tickets', section: 'tickets', inFundraising: true },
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
    if (item.alwaysVisible) return true
    if (item.inFundraising && siteMode.mode === 'fundraising' && siteMode.sections.fundraisers) return true
    if (item.requiresScheduleOrTonight) return Boolean(siteMode.sections.schedule || siteMode.sections.tonight)
    if (item.section) return Boolean(siteMode.sections[item.section])
    return false
  })
}

/** While the host class is fundraising, that page is what most visitors came for, so it sits next to Home. */
function withFundraisers({ mode, sections, navItems: links }: SiteMode): SiteLink[] {
  if (mode !== 'fundraising' || !sections.fundraisers || links.some((item) => item.to === '/host-year')) return links
  const after = links.findIndex((item) => item.to === '/') + 1
  return [...links.slice(0, after), { label: 'Fundraisers', to: '/host-year' }, ...links.slice(after)]
}

/** On game nights people want the standings in the short row; fundraisers stay in the menu. */
function gameWeekLinks({ mode, navItems: links, mobileBottomNav }: SiteMode): SiteLink[] {
  const short = mobileBottomNav.filter((item): item is SiteLink => item.to !== null)
  const standings = links.find((item) => item.to === '/standings')
  if (mode !== 'tournament_live' || !standings || short.some((item) => item.to === '/standings')) return short
  return short.map((item) => (item.to === '/host-year' ? standings : item))
}

export function PublicLayout() {
  return <SiteModeProvider><PublicShell /></SiteModeProvider>
}

function PublicShell() {
  usePageScroll()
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
  const desktopNavItems = withFundraisers(siteMode).filter((item) => !(hideInSeason && inSeasonPaths.has(item.to)))
  // The quick links only earn a row of their own once there are games to look up.
  const quickLinks = siteMode.mode === 'fundraising'
    ? []
    : gameWeekLinks(siteMode).filter((item) => !(hideInSeason && inSeasonPaths.has(item.to)))
  const visibleMenuItems = activeNavItemsForMode(siteMode)
  // "Recap" points at /history/2027, so History lets go of the highlight there.
  const recapPath = siteMode.navItems.some((item) => item.to.startsWith('/history/'))
  const endsHere = (to: string) => to === '/' || (to === '/history' && recapPath)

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

  const tournament = siteMode.tournament

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="site-header">
        <NavLink to="/" className="site-brand" onClick={() => setOpen(false)}>
          <img src="/brand/fd-crest.png" alt="" width={56} height={56} />
          <span>FD Alumni Basketball</span>
        </NavLink>
        <nav className="site-nav" aria-label="Primary navigation">
          {desktopNavItems.map((item) => <SiteNavLink key={item.to} to={item.to} end={endsHere(item.to)}>{item.label}</SiteNavLink>)}
        </nav>
        <button
          type="button"
          className="site-menu-button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? publicMenuId : undefined}
          onClick={() => setOpen(true)}
        >
          Menu <IconMenu size={24} />
        </button>
      </header>
      {quickLinks.length > 0 && (
        <nav className="site-tabs" aria-label="Tournament quick links">
          {quickLinks.map((item) => <SiteNavLink key={item.to} to={item.to} end={endsHere(item.to)}>{item.label}</SiteNavLink>)}
        </nav>
      )}

      {open && (
        <div className="site-menu" role="presentation">
          <button className="site-menu-backdrop" type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setOpen(false)} />
          <div ref={menuPanelRef} id={publicMenuId} className="site-menu-panel" role="dialog" aria-modal="true" aria-label="Site menu" tabIndex={-1}>
            <div className="site-menu-head">
              <img src="/brand/fd-crest.png" alt="" width={56} height={56} />
              <button ref={closeButtonRef} className="site-menu-button" type="button" aria-label="Close menu" onClick={() => setOpen(false)}>Close <IconClose size={24} /></button>
            </div>
            <nav className="site-menu-links" aria-label="Full menu navigation">
              {visibleMenuItems.map((item) => <PageLink key={item.to} item={item} end={endsHere(item.to)} onClick={() => setOpen(false)} />)}
            </nav>
            <NavLink className="site-menu-admin" to="/admin" onClick={() => setOpen(false)}>Organizer sign in</NavLink>
          </div>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="site-main">
        {backend.isUnavailable && (
          <div className="site-notice site-notice--warning" role="status">
            <p><strong>Live scores and schedules aren’t loading right now.</strong> Champions and tournament info still work.</p>
            <button type="button" className="fd-link" onClick={() => void backend.retry()} disabled={backend.isChecking}>
              {backend.isChecking ? 'Checking…' : 'Try again'}
            </button>
          </div>
        )}
        {waitingForInnerSiteMode ? (
          <div key="shell-skeleton" className="page-wait" role="status" aria-busy="true" aria-label="Loading page">
            <span className="sr-only">Loading page</span>
          </div>
        ) : (
          <div key="shell-content" className="site-main-body">
            {showLayoutAlerts && visibleAlerts.length > 0 && <AlertNotices alerts={visibleAlerts} />}
            <Outlet />
          </div>
        )}
      </main>

      <footer className="site-footer">
        <CenterCourt className="site-footer-court" line="#5d1427" floor="#4d0b1b" />
        <div className="fd-wrap site-footer-grid">
          <div className="site-footer-name">
            <img src="/brand/fd-crest.png" alt="Father Duenas crest" width={88} height={88} loading="lazy" />
            <p><strong>FD Alumni Basketball Tournament</strong>{tournament?.hostClassLabel && <span>Hosted in {tournament.year} by the {tournament.hostClassLabel}</span>}</p>
          </div>
          <nav className="site-footer-links" aria-label="All pages">
            {visibleMenuItems.map((item) => <PageLink key={item.to} item={item} end={endsHere(item.to)} />)}
          </nav>
          <div className="site-footer-links site-footer-links--out">
            <a href="https://fatherduenas.com/" target="_blank" rel="noreferrer">Father Duenas</a>
            <a href={externalHref(import.meta.env.VITE_CLUTCH_URL || 'https://www.clutchguam.com') || undefined} target="_blank" rel="noreferrer">Clutch Guam</a>
            <a href="https://guamsportsnetwork.com/" target="_blank" rel="noreferrer">Guam Sports Network</a>
            <NavLink to="/admin">Organizer sign in</NavLink>
          </div>
          <p className="site-credit">Built by <a href="https://shimizu-technology.com" target="_blank" rel="noreferrer">Shimizu Technology</a></p>
        </div>
      </footer>
    </div>
  )
}

/** "Tonight" isn't the current page while another night is open; tapping it goes back to tonight. */
function SiteNavLink({ to, end, onClick, children }: { to: string; end: boolean; onClick?: () => void; children: ReactNode }) {
  const { pathname, search } = useLocation()
  if (to === '/today' && pathname === '/today' && otherNight(search)) return <Link to={to} onClick={onClick}>{children}</Link>
  return <NavLink to={to} end={end} onClick={onClick}>{children}</NavLink>
}

/** A page in the menu or footer. The class finder is a section, so it is never "the current page". */
function PageLink({ item, end, onClick }: { item: PublicNavItem; end: boolean; onClick?: () => void }) {
  const { pathname } = useLocation()
  if (item.to !== classFinderPath) return <SiteNavLink to={item.to} end={end} onClick={onClick}>{item.label}</SiteNavLink>
  // Home and History both have the finder, and the browser scrolls to it by itself there.
  if (pathname === '/' || pathname === '/history') return <a href="#find-your-class" onClick={onClick}>{item.label}</a>
  return <Link to={item.to} onClick={onClick}>{item.label}</Link>
}

export function AlertNotices({ alerts, to }: { alerts: TournamentAlert[]; to?: string }) {
  return (
    <section className="site-alerts" aria-label="Tournament alerts">
      {alerts.map((alert) => (
        <div key={alert.id} className={`site-notice site-notice--${alert.severity}`} role={alert.severity === 'urgent' ? 'alert' : 'status'}>
          <p><strong>{alert.title}</strong> {alert.message}</p>
          {to && <Link className="fd-link" to={to}>Tonight’s guide</Link>}
        </div>
      ))}
    </section>
  )
}
