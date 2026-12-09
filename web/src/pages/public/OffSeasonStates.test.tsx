import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { offlineSiteMode } from '../../lib/siteMode'
import * as backendHook from '../../hooks/useBackendAvailability'
import { PublicLayout } from '../../components/PublicLayout'
import { HostYearShowcase } from '../../components/HostYearShowcase'
import { hostYear } from '../../test/fundraiserFixtures'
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

    expect(await screen.findByRole('heading', { name: /schedule hasn’t been published yet/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back to Host Year/i })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: /Tournament History/i })).toHaveAttribute('href', '/history')
    expect(screen.queryByText(/Clear filters/i)).not.toBeInTheDocument()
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

    expect(await screen.findByRole('heading', { name: /Division standings aren’t posted yet/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back to Host Year/i })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: /Tournament History/i })).toHaveAttribute('href', '/history')
    expect(screen.queryByText(/Pool score coverage/i)).not.toBeInTheDocument()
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

    expect(await screen.findByText('Standings update after pool games go final.')).toBeInTheDocument()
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

    expect(await screen.findByRole('heading', { name: /Tonight at The Jungle isn’t active yet/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back to Host Year/i })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: /Tournament History/i })).toHaveAttribute('href', '/history')
    expect(screen.queryByText(/Other date/i)).not.toBeInTheDocument()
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

    expect(await screen.findByRole('heading', { name: /Playoff bracket isn’t published yet/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back to Host Year/i })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: /Tournament History/i })).toHaveAttribute('href', '/history')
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

    const footerNav = within(screen.getByRole('navigation', { name: 'More tournament pages' }))
    for (const label of ['Today', 'Schedule', 'Teams', 'Standings', 'Bracket', 'Watch']) {
      expect(footerNav.queryByRole('link', { name: label })).not.toBeInTheDocument()
    }

    fireEvent.click(screen.getByRole('button', { name: /Open more menu/i }))
    const drawer = within(screen.getByRole('dialog', { name: /Site menu/i }))
    for (const label of ['Today', 'Schedule', 'Teams', 'Standings', 'Bracket', 'Watch']) {
      expect(drawer.queryByRole('link', { name: label })).not.toBeInTheDocument()
    }
  })
})

describe('HostYearShowcase hero CTA hierarchy and pluralization', () => {
  it('renders strictly one primary CTA in the hero and uses singular "1 post"', () => {
    const { container } = render(
      <MemoryRouter>
        <HostYearShowcase
          data={{
            ...hostYear,
            campaign: {
              ...hostYear.campaign,
              donationUrl: 'https://example.com/donate',
              golfUrl: 'https://example.com/golf',
            },
            hafapass: {
              ...hostYear.hafapass,
              allTicketsUrl: 'https://example.com/tickets',
            },
          }}
        />
      </MemoryRouter>,
    )

    const hero = container.querySelector('.host-hero-card')!
    const primaryButtons = hero.querySelectorAll('.btn.primary')
    expect(primaryButtons).toHaveLength(1)
    expect(primaryButtons[0]).toHaveTextContent('Support & Donate')
    expect(within(hero as HTMLElement).getByRole('link', { name: /Alumni Golf/i })).not.toHaveClass('primary')
    expect(within(hero as HTMLElement).getByRole('link', { name: /Tickets on HåfaPass/i })).not.toHaveClass('primary')
    expect(screen.getByText('1 post')).toBeInTheDocument()
    expect(screen.queryByText('1 posts')).not.toBeInTheDocument()
  })

  it('falls back to #upcoming-fundraisers as the single primary CTA when no external links exist', () => {
    const { container } = render(
      <MemoryRouter>
        <HostYearShowcase
          data={{
            ...hostYear,
            campaign: {
              ...hostYear.campaign,
              donationUrl: null,
              golfUrl: null,
            },
            hafapass: {
              ...hostYear.hafapass,
              allTicketsUrl: null,
            },
          }}
        />
      </MemoryRouter>,
    )

    const hero = container.querySelector('.host-hero-card')!
    const primaryButtons = hero.querySelectorAll('.btn.primary')
    expect(primaryButtons).toHaveLength(1)
    expect(primaryButtons[0]).toHaveAttribute('href', '#upcoming-fundraisers')
    const anchors = container.querySelectorAll('#upcoming-fundraisers')
    expect(anchors).toHaveLength(1)
    expect(within(anchors[0] as HTMLElement).getByRole('heading', { name: /Upcoming fundraisers/i })).toBeInTheDocument()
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

    expect(await screen.findByText('Standings update after pool games go final.')).toBeInTheDocument()
    expect(screen.queryByText(/Pool score coverage/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Clear filters/i)).not.toBeInTheDocument()
  })
})
