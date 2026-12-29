import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { offlineSiteMode } from '../../lib/siteMode'
import * as backendHook from '../../hooks/useBackendAvailability'
import { PublicLayout } from '../../components/PublicLayout'
import { SchedulePage } from './SchedulePage'
import { StandingsPage } from './StandingsPage'
import { TodayPage } from './TodayPage'
import { BracketPage } from './BracketPage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function mockAvailableBackend() {
  vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
    status: 'available',
    isUnavailable: false,
    isChecking: false,
    retry: vi.fn(async () => {}),
    reportUnavailable: vi.fn(),
    reportAvailable: vi.fn(),
  })
}

function renderInPublicLayout(initialPath: string, element: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path={initialPath} element={element} />
          <Route path="*" element={<div>Other</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('Off-season unpublished states', () => {
  it('renders clean off-season state on SchedulePage without filters or Today callout', async () => {
    mockAvailableBackend()
    vi.spyOn(api, 'publicSiteMode').mockResolvedValue({ siteMode: offlineSiteMode, alerts: [] })
    vi.spyOn(api, 'publicSchedule').mockResolvedValue({
      tournament: null,
      games: [],
      teams: [],
      divisions: [],
      phases: [],
    })

    renderInPublicLayout('/schedule', <SchedulePage />)

    expect(await screen.findByRole('heading', { name: 'No games yet' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Look back at 2026' })).toHaveAttribute('href', '/history/2026')
    expect(screen.queryByText('Clear')).not.toBeInTheDocument()
    expect(screen.queryByText(/Today at The Jungle/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Open Today/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Playoff bracket/i })).not.toBeInTheDocument()
  })

  it('renders clean off-season state on StandingsPage without 0% stats or staff copy', async () => {
    mockAvailableBackend()
    vi.spyOn(api, 'publicSiteMode').mockResolvedValue({ siteMode: offlineSiteMode, alerts: [] })
    vi.spyOn(api, 'publicStandings').mockResolvedValue({
      tournament: null,
      standings: [],
      divisions: [],
      divisionStandings: [],
      scoreCoverage: { scoredGames: 0, totalGames: 0, percent: 0 },
    })

    renderInPublicLayout('/standings', <StandingsPage />)

    expect(await screen.findByRole('heading', { name: 'No standings yet' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Look back at 2026' })).toHaveAttribute('href', '/history/2026')
    expect(screen.queryByText(/pool games are final/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/recompute job/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Assign teams/i)).not.toBeInTheDocument()
  })

  it('uses plain public copy on StandingsPage when published season has no final scores yet', async () => {
    vi.spyOn(api, 'publicStandings').mockResolvedValue({
      tournament: {
        id: '10', year: 2027, name: '2027 FD Alumni', startDate: '2027-06-25', endDate: '2027-07-15',
        status: 'upcoming', enablePlayerStats: false,
      },
      standings: [],
      divisions: ['Maroon'],
      divisionStandings: [],
      scoreCoverage: { scoredGames: 0, totalGames: 12, percent: 0 },
    })

    render(<MemoryRouter><StandingsPage /></MemoryRouter>)

    expect(await screen.findByText('Records fill in as pool games go final.')).toBeInTheDocument()
    expect(screen.queryByText(/recompute job/i)).not.toBeInTheDocument()
  })

  it('renders clean off-season state on TodayPage without date picker or Full schedule CTA', async () => {
    mockAvailableBackend()
    vi.spyOn(api, 'publicSiteMode').mockResolvedValue({ siteMode: offlineSiteMode, alerts: [] })
    vi.spyOn(api, 'publicToday').mockResolvedValue({
      tournament: null,
      date: '2026-12-09',
      scheduledDates: [],
      requestedDate: '2026-12-09',
      resolvedDate: '2026-12-09',
      nextScheduledDate: null,
      isRestDay: true,
      games: [],
      linkedCampaignEvents: [],
      sponsors: [],
      lastUpdatedAt: null,
      alerts: [],
      gameDayNote: null,
      updates: [],
      predictionPolls: [],
    })

    renderInPublicLayout('/today', <TodayPage />)

    expect(await screen.findByRole('heading', { name: 'No games tonight' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Look back at 2026' })).toHaveAttribute('href', '/history/2026')
    expect(screen.queryByText(/Pick a date/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Full schedule/i })).not.toBeInTheDocument()
  })

  it('renders clean off-season state on BracketPage without standings or schedule buttons', async () => {
    mockAvailableBackend()
    vi.spyOn(api, 'publicSiteMode').mockResolvedValue({ siteMode: offlineSiteMode, alerts: [] })
    vi.spyOn(api, 'publicBracket').mockResolvedValue({
      tournament: null,
      divisions: [],
    })

    renderInPublicLayout('/bracket', <BracketPage />)

    expect(await screen.findByRole('heading', { name: 'No bracket yet' })).toBeInTheDocument()
    expect(screen.getByText(/The tournament board sets the bracket\./)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /standings/i })).toBeNull()
    expect(screen.getByRole('link', { name: 'Look back at 2026' })).toHaveAttribute('href', '/history/2026')
    expect(screen.queryByRole('link', { name: /Full schedule/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Standings/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /View current standings/i })).not.toBeInTheDocument()
  })

  it('hides in-season links from desktop nav, mobile drawer, and footer in fundraising mode when schedule is unpublished', async () => {
    mockAvailableBackend()
    const siteModeSpy = vi.spyOn(api, 'publicSiteMode').mockResolvedValue({
      siteMode: {
        ...offlineSiteMode,
        mode: 'fundraising',
        schedulePublished: false,
        sections: {
          ...offlineSiteMode.sections,
          fundraisers: true,
          tonight: true,
          schedule: true,
          teams: true,
          standings: true,
          bracket: true,
        },
        navItems: [
          { label: 'Home', to: '/' },
          { label: 'Today', to: '/today' },
          { label: 'Schedule', to: '/schedule' },
          { label: 'History', to: '/history' },
        ],
        mobileBottomNav: [
          { label: 'Home', to: '/' },
          { label: 'Schedule', to: '/schedule' },
          { label: 'History', to: '/history' },
          { label: 'More', to: null },
        ],
      },
      alerts: [],
    })

    renderInPublicLayout('/info', <div>Tournament Info</div>)

    expect(await screen.findByText('Tournament Info')).toBeInTheDocument()
    expect(siteModeSpy).toHaveBeenCalled()

    const primary = within(screen.getByRole('navigation', { name: 'Primary navigation' }))
    expect(await primary.findByRole('link', { name: 'History' })).toBeInTheDocument()
    for (const label of ['Today', 'Schedule', 'Teams', 'Standings', 'Bracket', 'Watch']) {
      expect(primary.queryByRole('link', { name: label })).not.toBeInTheDocument()
    }

    const footerNav = within(screen.getByRole('navigation', { name: 'All pages' }))
    for (const label of ['Today', 'Schedule', 'Teams', 'Standings', 'Bracket', 'Watch']) {
      expect(footerNav.queryByRole('link', { name: label })).not.toBeInTheDocument()
    }

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const drawer = within(screen.getByRole('dialog', { name: /Site menu/i }))
    for (const label of ['Today', 'Schedule', 'Teams', 'Standings', 'Bracket', 'Watch']) {
      expect(drawer.queryByRole('link', { name: label })).not.toBeInTheDocument()
    }
  })
})

describe('StandingsPage public copy', () => {
  it('hides 0% pool stats and uses plain filter wording on StandingsPage', async () => {
    vi.spyOn(api, 'publicStandings').mockResolvedValue({
      tournament: {
        id: '10', year: 2027, name: '2027 FD Alumni', startDate: '2027-06-25', endDate: '2027-07-15',
        status: 'upcoming', enablePlayerStats: false,
      },
      standings: [],
      divisions: ['Maroon'],
      divisionStandings: [],
      scoreCoverage: { scoredGames: 0, totalGames: 0, percent: 0 },
    })

    render(<MemoryRouter><StandingsPage /></MemoryRouter>)

    expect(await screen.findByText('Records fill in as pool games go final.')).toBeInTheDocument()
    expect(screen.queryByText(/pool games are final/i)).not.toBeInTheDocument()
    expect(screen.queryByText('Clear')).not.toBeInTheDocument()
  })
})
