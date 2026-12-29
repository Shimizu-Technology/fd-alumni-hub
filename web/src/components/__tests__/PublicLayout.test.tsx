import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { offlineSiteMode } from '../../lib/siteMode'
import { NotFoundPage } from '../../pages/public/NotFoundPage'
import { PublicLayout } from '../PublicLayout'
import * as backendHook from '../../hooks/useBackendAvailability'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('PublicLayout', () => {
  it('opens a page whose link has a broken section name', () => {
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
      status: 'available', isUnavailable: false, isChecking: false, retry: vi.fn(async () => {}), reportUnavailable: vi.fn(), reportAvailable: vi.fn(),
    })
    render(<MemoryRouter initialEntries={['/#50%']}><Routes><Route element={<PublicLayout />}><Route index element={<div>Home Body</div>} /></Route></Routes></MemoryRouter>)
    expect(screen.getByText('Home Body')).toBeInTheDocument()
  })

  it('renders offline status banner with Retry button when API is unavailable', () => {
    const retry = vi.fn(async () => {})
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
      status: 'unavailable',
      isUnavailable: true,
      isChecking: false,
      retry,
      reportUnavailable: vi.fn(),
      reportAvailable: vi.fn(),
    })

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<div>Home Body</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText(/Live scores and schedules aren’t loading right now/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('opens and closes the site menu with the Menu button and Escape', () => {
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
      status: 'available',
      isUnavailable: false,
      isChecking: false,
      retry: vi.fn(async () => {}),
      reportUnavailable: vi.fn(),
      reportAvailable: vi.fn(),
    })

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<div>Home Body</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    const moreBtn = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(moreBtn)
    expect(screen.getByRole('dialog', { name: /Site menu/i })).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: /Site menu/i })).not.toBeInTheDocument()
  })

  it('links the crest and name home', () => {
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
      status: 'available',
      isUnavailable: false,
      isChecking: false,
      retry: vi.fn(async () => {}),
      reportUnavailable: vi.fn(),
      reportAvailable: vi.fn(),
    })

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<div>Home Body</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    const brandLink = screen.getByRole('link', { name: 'FD Alumni Basketball' })
    expect(brandLink).toHaveAttribute('href', '/')
  })
})

describe('seasonal navigation', () => {
  const modes = [
    ['fundraising', ['Home', 'History', 'Gallery', 'Sponsors', 'Info'], ['Home', 'History', 'Sponsors']],
    ['schedule_ready', ['Home', 'Schedule', 'Teams', 'Tickets', 'Bracket', 'History'], ['Home', 'Schedule', 'Tickets']],
    ['tournament_live', ['Tonight', 'Schedule', 'Standings', 'Bracket', 'Tickets', 'History'], ['Tonight', 'Schedule', 'Tickets']],
    ['tournament_recap', ['Recap', 'History', 'Fundraisers'], ['Recap', 'History']],
  ] as const

  it('refreshes seasonal navigation on a page that stays open', async () => {
    vi.useFakeTimers()
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
      status: 'available', isUnavailable: false, isChecking: false,
      retry: vi.fn(async () => {}), reportUnavailable: vi.fn(), reportAvailable: vi.fn(),
    })
    vi.spyOn(api, 'publicSiteMode')
      .mockResolvedValueOnce({ siteMode: offlineSiteMode, alerts: [] })
      .mockResolvedValue({ siteMode: {
        ...offlineSiteMode, mode: 'tournament_live', navItems: [{ label: 'Tonight', to: '/today' }],
      }, alerts: [] })
    render(<MemoryRouter initialEntries={['/schedule']}>
      <Routes><Route element={<PublicLayout />}><Route path="*" element={<div>Schedule content</div>} /></Route></Routes>
    </MemoryRouter>)
    await act(async () => {})
    const primary = within(screen.getByRole('navigation', { name: 'Primary navigation' }))
    expect(primary.queryByRole('link', { name: 'Tonight' })).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(45_000) })
    expect(primary.getByRole('link', { name: 'Tonight' })).toHaveAttribute('href', '/today')
    expect(screen.getByText('Schedule content')).toBeInTheDocument()
  })

  it.each(modes)('renders %s navigation and keeps urgent warnings and the 404 visible', async (mode, desktop, bottom) => {
    const paths: Record<string, string> = { Home: '/', Fundraisers: '/host-year', Tonight: '/today', Recap: '/history/2090' }
    const link = (label: string) => ({ label, to: paths[label] || `/${label.toLowerCase()}` })
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
      status: 'available', isUnavailable: false, isChecking: false,
      retry: vi.fn(async () => {}), reportUnavailable: vi.fn(), reportAvailable: vi.fn(),
    })
    vi.spyOn(api, 'publicSiteMode').mockResolvedValue({
      siteMode: { ...offlineSiteMode, mode, navItems: desktop.map(link), mobileBottomNav: [...bottom.map(link), { label: 'More', to: null }] },
      alerts: [{
        id: '1', severity: 'urgent', title: 'Storm warning', message: 'Check road conditions.',
        active: true, tournamentId: null, startsAt: null, expiresAt: null,
      }],
    })
    render(
      <MemoryRouter initialEntries={['/missing']}>
        <Routes><Route element={<PublicLayout />}><Route path="*" element={<NotFoundPage />} /></Route></Routes>
      </MemoryRouter>,
    )
    if (mode === 'tournament_recap') {
      expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    } else {
      expect(await screen.findByRole('alert')).toHaveTextContent('Storm warning')
    }
    const primary = within(screen.getByRole('navigation', { name: 'Primary navigation' }))
    expect(primary.getAllByRole('link').map((entry) => entry.textContent)).toEqual(desktop)
    const quick = screen.queryByRole('navigation', { name: 'Tournament quick links' })
    // Off season the menu is enough, so the extra row only shows once there are games.
    if (mode === 'fundraising') expect(quick).toBeNull()
    else expect(within(quick!).getAllByRole('link').map((entry) => entry.textContent)).toEqual(bottom)
    expect(screen.getByRole('button', { name: 'Menu' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Organizer sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /GuamTime/i })).not.toBeInTheDocument()
  })

  it('hides inactive off-season links from the mobile drawer and footer in fundraising mode', async () => {
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
      status: 'available', isUnavailable: false, isChecking: false,
      retry: vi.fn(async () => {}), reportUnavailable: vi.fn(), reportAvailable: vi.fn(),
    })
    vi.spyOn(api, 'publicSiteMode').mockResolvedValue({
      siteMode: offlineSiteMode,
      alerts: [],
    })
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes><Route element={<PublicLayout />}><Route index element={<div>Home</div>} /></Route></Routes>
      </MemoryRouter>,
    )
    await act(async () => {})
    const footerNav = within(screen.getByRole('navigation', { name: 'All pages' }))
    expect(footerNav.getByRole('link', { name: 'News' })).toBeInTheDocument()
    expect(footerNav.queryByRole('link', { name: 'Schedule' })).not.toBeInTheDocument()
    expect(footerNav.queryByRole('link', { name: 'Bracket' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const drawer = within(screen.getByRole('dialog', { name: /Site menu/i }))
    expect(drawer.getByRole('link', { name: 'History' })).toBeInTheDocument()
    expect(drawer.getByRole('link', { name: 'Sponsors' })).toBeInTheDocument()
    expect(drawer.queryByRole('link', { name: 'Schedule' })).not.toBeInTheDocument()
    expect(drawer.queryByRole('link', { name: 'Standings' })).not.toBeInTheDocument()
    expect(drawer.queryByRole('link', { name: 'Fundraisers' })).not.toBeInTheDocument()
  })

  it.each([
    ['fundraising', 'Primary navigation', ['Home', 'Fundraisers', 'History']],
    ['tournament_live', 'Tournament quick links', ['Tonight', 'Schedule', 'Tickets', 'Standings']],
  ] as const)('puts what people came for first during %s', async (mode, name, expected) => {
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
      status: 'available', isUnavailable: false, isChecking: false,
      retry: vi.fn(async () => {}), reportUnavailable: vi.fn(), reportAvailable: vi.fn(),
    })
    const link = (label: string, to = `/${label.toLowerCase()}`) => ({ label, to })
    const live = mode === 'tournament_live'
    vi.spyOn(api, 'publicSiteMode').mockResolvedValue({ alerts: [], siteMode: {
      ...offlineSiteMode, mode, schedulePublished: live, sections: { ...offlineSiteMode.sections, fundraisers: true },
      navItems: live ? [link('Tonight', '/today'), link('Schedule'), link('Standings')] : [link('Home', '/'), link('History')],
      mobileBottomNav: live ? [link('Tonight', '/today'), link('Schedule'), link('Tickets'), link('Fundraisers', '/host-year')] : [],
    } })
    render(<MemoryRouter initialEntries={['/history']}><Routes><Route element={<PublicLayout />}><Route path="*" element={<div>Page</div>} /></Route></Routes></MemoryRouter>)
    await screen.findByText('Page')
    expect(within(screen.getByRole('navigation', { name })).getAllByRole('link').map((entry) => entry.textContent)).toEqual(expected)
    const footer = within(screen.getByRole('navigation', { name: 'All pages' }))
    expect(footer.getByRole('link', { name: 'Fundraisers' })).toHaveAttribute('href', '/host-year')
    expect(footer.getByRole('link', { name: 'Find your class' })).toHaveAttribute('href', expect.stringMatching(/#find-your-class$/))
    if (!live) expect(footer.getByRole('link', { name: 'Tickets' })).toHaveAttribute('href', '/tickets')
  })

  it('fetches /site-mode only once across checking->available transitions and releases skeleton after 3s timeout', async () => {
    vi.useFakeTimers()
    const siteModeSpy = vi.spyOn(api, 'publicSiteMode').mockReturnValue(new Promise(() => {}))
    const backendState = {
      status: 'checking' as 'checking' | 'available',
      isUnavailable: false,
      isChecking: true,
      retry: vi.fn(async () => {}),
      reportUnavailable: vi.fn(),
      reportAvailable: vi.fn(),
    }
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockImplementation(() => ({ ...backendState }))

    const { rerender } = render(
      <MemoryRouter initialEntries={['/schedule']}>
        <Routes><Route element={<PublicLayout />}><Route path="*" element={<div>Inner page ready</div>} /></Route></Routes>
      </MemoryRouter>,
    )

    expect(siteModeSpy).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Inner page ready')).not.toBeInTheDocument()

    backendState.status = 'available'
    backendState.isChecking = false
    rerender(
      <MemoryRouter initialEntries={['/schedule']}>
        <Routes><Route element={<PublicLayout />}><Route path="*" element={<div>Inner page ready</div>} /></Route></Routes>
      </MemoryRouter>,
    )

    expect(siteModeSpy).toHaveBeenCalledTimes(1)

    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(screen.getByText('Inner page ready')).toBeInTheDocument()
  })
})
