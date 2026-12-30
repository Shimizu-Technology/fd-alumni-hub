import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import * as siteModeContext from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { offlineSiteMode } from '../../lib/siteMode'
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

it('puts alerts first, then food, events and notes, votes and the host class', async () => {
  vi.spyOn(api, 'publicToday').mockResolvedValue(payload)
  render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)

  await screen.findByText('Chicken plate')
  const alerts = screen.getByRole('alert')
  const hierarchy = [
    alerts, screen.getByRole('heading', { name: 'Food and drinks' }), screen.getByRole('heading', { name: 'Also that night' }),
    screen.getByRole('heading', { name: 'Good to know' }), screen.getByRole('heading', { name: 'Who wins?', level: 2 }),
    screen.getByRole('heading', { name: 'The hosts' }),
  ]
  hierarchy.slice(1).forEach((section, index) => expect(hierarchy[index].compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
  expect(screen.getByText('Sold out')).toBeInTheDocument()
  expect(screen.getByText('Father-Son Night')).toBeInTheDocument()
  expect(screen.queryByText('Legacy BBQ')).not.toBeInTheDocument()
})

it('only calls a night tonight when it is', async () => {
  vi.useFakeTimers({ now: new Date('2032-07-03T09:00:00Z'), toFake: ['Date'] })
  vi.spyOn(api, 'publicToday').mockResolvedValue(payload)
  render(<MemoryRouter initialEntries={['/today']}><TodayPage /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Also tonight' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tonight in The Jungle')
  cleanup()
  vi.setSystemTime(new Date('2032-07-02T09:00:00Z'))
  render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Also that night' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Saturday, July 3')
  vi.useRealTimers()
})

it('jumps from a rest day to the next dated guide and falls back to the legacy menu', async () => {
  const fetch = vi.spyOn(api, 'publicToday').mockImplementation(async ({ date: selected } = {}) => (
    selected === next
      ? { ...payload, date: next, resolvedDate: next, requestedDate: next, updates: [], isRestDay: false, nextScheduledDate: null,
        gameDayNote: { ...payload.gameDayNote!, date: next, menuItems: [] } }
      : { ...payload, gameDayNote: null, updates: [], predictionPolls: [] }
  ))
  render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Rest day. No games.' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Good to know' })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Also that night' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Next game night/ }))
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
  expect(await screen.findByRole('heading', { name: 'Rest day. No games.' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Next game night/ })).toBeInTheDocument()
})

it('shows each side’s score, marks the winner and lists only links that exist', async () => {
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

  // Its tickets are for the tournament now selling.
  const season = { id: '1', name: 'Alumni Tournament', year: 2090, startDate: '2090-07-01', endDate: '2090-07-20', status: 'live' as const }
  vi.spyOn(siteModeContext, 'useSiteMode').mockReturnValue({ siteMode: { ...offlineSiteMode, tournament: season }, siteModeResolved: true, siteModeAt: Date.now(), alerts: [], acceptSiteMode: vi.fn(), setHomeAlertsInline: vi.fn() } as never)
  vi.spyOn(api, 'publicToday').mockResolvedValue({
    ...payload,
    tournament: season,
    isRestDay: false,
    games: [finalGame, linkedGame],
  })

  const { container } = render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Games' })

  // The game being played comes first, with only the links that exist.
  const [live, finished] = [...container.querySelectorAll('.game-row')]
  expect(live).toHaveTextContent('Live')
  expect(live.querySelector('a[href="https://hafapass.com/e/fd-game"]')).not.toBeNull()
  expect(live.querySelector('a[href="https://youtube.com/watch?v=live123"]')).not.toBeNull()

  const sides = finished.querySelectorAll('.game-side')
  expect(sides[0]).toHaveTextContent('2016')
  expect(sides[0]).toHaveTextContent('51')
  expect(sides[0]).not.toHaveClass('is-winner')
  expect(sides[1]).toHaveTextContent('2017')
  expect(sides[1]).toHaveTextContent('54')
  expect(sides[1]).toHaveClass('is-winner')
  expect(finished.querySelector('.game-extra')).toBeNull()
  expect(screen.queryByText(/pending/i)).not.toBeInTheDocument()
})

it('shows an offline saved-scores notice with timestamp when the browser goes offline', async () => {
  vi.spyOn(api, 'publicToday').mockResolvedValue({
    ...payload,
    lastUpdatedAt: `${date}T19:42:00+10:00`,
  })
  render(<MemoryRouter initialEntries={[`/today?date=${date}`]}><TodayPage /></MemoryRouter>)
  await screen.findByText('Chicken plate')

  fireEvent(window, new Event('offline'))
  expect(await screen.findByRole('status')).toHaveTextContent('You’re offline. Showing saved scores from 7:42 PM.')

  fireEvent(window, new Event('online'))
  await waitFor(() => expect(screen.queryByText(/You’re offline/)).not.toBeInTheDocument())
})
