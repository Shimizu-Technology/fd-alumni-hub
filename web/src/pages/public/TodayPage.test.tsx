import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import type { TonightPayload } from '../../lib/types'
import { TodayPage } from './TodayPage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const date = '2032-07-03'
const next = '2032-07-05'
const payload: TonightPayload = {
  tournament: null, date, scheduledDates: [date, next], requestedDate: date, resolvedDate: date, nextScheduledDate: next, isRestDay: true,
  games: [], linkedCampaignEvents: [], sponsors: [], lastUpdatedAt: null,
  alerts: [{ id: 'a1', severity: 'urgent', title: 'Weather delay', message: 'Check again soon.', active: true, tournamentId: null, startsAt: null, expiresAt: null }],
  gameDayNote: {
    id: 'n1', tournamentId: '1', date, hostClass: null, foodMenu: 'Legacy BBQ', announcement: null, sponsorShoutout: null, active: true,
    menuItems: [{ name: 'Chicken plate', price: '$12', category: 'Food', available: false }],
    specialEvents: [{ title: 'Father-Son Night' }],
    hostSpotlight: { headline: 'Meet Class of 2017', photoUrl: '/host.jpg' },
  },
  updates: [{ id: 'u1', tournamentId: '1', title: 'Parking update', body: 'Use the west lot.', targetDate: date, status: 'published', publishedAt: date, expiresAt: null, pinned: true }],
  predictionPolls: [{
    id: 'p1', tournamentId: '1', pollType: 'tournament', question: 'Who wins?', status: 'open', gameId: null, options: [], open: true, closesAt: null, totalVotes: 0, selectedTeamId: null,
  }],
}

it('places alerts and predictions above the companion sections on mobile', async () => {
  vi.spyOn(api, 'publicToday').mockResolvedValue(payload)
  render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)

  await screen.findByText('Chicken plate')
  const alerts = screen.getByRole('alert')
  const hierarchy = [
    alerts, screen.getByRole('heading', { name: 'Fan Predictions' }), screen.getByRole('heading', { name: 'Host Class Spotlight' }),
    screen.getByRole('heading', { name: 'Food & Drink Menu' }), screen.getByRole('heading', { name: /Special Events/ }),
    screen.getByRole('heading', { name: 'Organizer Updates' }),
  ]
  hierarchy.slice(1).forEach((section, index) => expect(hierarchy[index].compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
  expect(screen.getByText('Sold out')).toBeInTheDocument()
  expect(screen.getByText('$12')).toBeInTheDocument()
  expect(screen.getByText('Father-Son Night')).toBeInTheDocument()
  expect(screen.queryByText('Legacy BBQ')).not.toBeInTheDocument()
})

it('jumps from a rest day to the next dated guide and falls back to the legacy menu', async () => {
  const fetch = vi.spyOn(api, 'publicToday').mockImplementation(async ({ date: selected } = {}) => (
    selected === next
      ? { ...payload, date: next, resolvedDate: next, requestedDate: next, updates: [], isRestDay: false, nextScheduledDate: null,
        gameDayNote: { ...payload.gameDayNote!, date: next, menuItems: [] } }
      : { ...payload, gameDayNote: null, updates: [], predictionPolls: [] }
  ))
  render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Rest day at The Jungle' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Organizer Updates' })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: /Special Events/ })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Next scheduled night/ }))
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ date: next }), expect.anything()))
  expect(await screen.findByText('Legacy BBQ')).toBeInTheDocument()
  expect(screen.queryByText('Parking update')).not.toBeInTheDocument()
})

it('shows the rest-day empty state when a published note has no populated fields', async () => {
  vi.spyOn(api, 'publicToday').mockResolvedValue({
    ...payload,
    updates: [],
    predictionPolls: [],
    gameDayNote: {
      id: 'n-empty', tournamentId: '1', date, hostClass: null, foodMenu: null, announcement: null,
      sponsorShoutout: null, active: true, menuItems: [], specialEvents: [], hostSpotlight: {}, photos: [],
    },
  })
  render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Rest day at The Jungle' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Next scheduled night/ })).toBeInTheDocument()
})

it('renders per-row away/home scores with winner emphasis and hides pending ticket/stream chips', async () => {
  const finalGame = {
    id: 'g-final',
    tournamentId: '1',
    homeTeamId: 't-home',
    awayTeamId: 't-away',
    startTime: `${date}T19:00:00+10:00`,
    status: 'final' as const,
    homeScore: 54,
    awayScore: 51,
    division: 'Maroon',
    gameNumber: 'G1',
    streamUrl: null,
    ticketUrl: null,
    venue: 'The Jungle',
    notes: null,
    bracketCode: null,
    homeTeam: { id: 't-home', displayName: 'Class of 2017', division: 'Maroon', classYearLabel: '2017', classCohorts: [] },
    awayTeam: { id: 't-away', displayName: 'Class of 2016', division: 'Maroon', classYearLabel: '2016', classCohorts: [] },
  }
  const linkedGame = {
    ...finalGame,
    id: 'g-live',
    status: 'live' as const,
    homeScore: 30,
    awayScore: 28,
    ticketUrl: 'https://hafapass.com/e/fd-game',
    streamUrl: 'https://youtube.com/watch?v=live123',
  }

  vi.spyOn(api, 'publicToday').mockResolvedValue({
    ...payload,
    isRestDay: false,
    games: [finalGame, linkedGame],
  })

  const { container } = render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Tip-offs & Live Scores' })

  const cards = container.querySelectorAll('.today-game-card')
  expect(cards).toHaveLength(2)

  // First card: final game with per-row scores, winner emphasis on home row, no combined score strip, no pending chips or empty actions
  const finalRows = cards[0].querySelectorAll('.today-scoreboard-row')
  expect(finalRows).toHaveLength(2)
  expect(finalRows[0]).toHaveTextContent('Class of 2016')
  expect(finalRows[0]).toHaveTextContent('51')
  expect(finalRows[0]).not.toHaveClass('today-scoreboard-row--winner')
  expect(finalRows[1]).toHaveTextContent('Class of 2017')
  expect(finalRows[1]).toHaveTextContent('54')
  expect(finalRows[1]).toHaveClass('today-scoreboard-row--winner')
  expect(cards[0].textContent).not.toContain('51 – 54')
  expect(cards[0].querySelector('.today-score-strip')).toBeNull()
  expect(cards[0].querySelector('.game-actions')).toBeNull()
  expect(screen.queryByText(/Tickets pending/i)).not.toBeInTheDocument()
  expect(screen.queryByText(/Stream pending/i)).not.toBeInTheDocument()

  // Second card: live game with real ticket and stream links renders those actions
  expect(cards[1].querySelector('.game-actions')).not.toBeNull()
  expect(cards[1].querySelector('a[href="https://hafapass.com/e/fd-game"]')).not.toBeNull()
  expect(cards[1].querySelector('a[href="https://youtube.com/watch?v=live123"]')).not.toBeNull()
})

it('shows an offline saved-scores notice with timestamp when the browser goes offline', async () => {
  vi.spyOn(api, 'publicToday').mockResolvedValue({
    ...payload,
    lastUpdatedAt: `${date}T19:42:00+10:00`,
  })
  render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)
  await screen.findByText('Chicken plate')

  fireEvent(window, new Event('offline'))
  expect(await screen.findByRole('status')).toHaveTextContent(/Offline · showing saved scores as of .* Guam time\./)

  fireEvent(window, new Event('online'))
  await waitFor(() => expect(screen.queryByText(/Offline · showing saved scores/)).not.toBeInTheDocument())
})
