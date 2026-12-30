import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PublicLayout } from '../../components/PublicLayout'
import { SiteModeProvider } from '../../contexts/SiteModeContext'
import * as backendHook from '../../hooks/useBackendAvailability'
import { api, ApiError } from '../../lib/api'
import { withoutFilledSlots } from '../../lib/gameView'
import { offlineSiteMode } from '../../lib/siteMode'
import { staticChampionRecords } from '../../lib/staticChampions'
import type { Game, TonightPayload } from '../../lib/types'
import { hostYear, tournament } from '../../test/fundraiserFixtures'
import { ClassProfilePage } from './ClassProfilePage'
import { HistoryDetailPage } from './HistoryDetailPage'
import { HomePage } from './HomePage'
import { StandingsPage } from './StandingsPage'
import { TicketsPage } from './TicketsPage'
import { TodayPage } from './TodayPage'

/** What June asks of the site: a slow gym, a half-filled record, a class looking itself up. */

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const night = '2032-07-03'
const team = (id: string, displayName: string) => ({ id, displayName, division: 'Maroon', classYearLabel: displayName, classCohorts: [] })
const game = (id: string, change: Partial<Game> = {}) => ({
  id, tournamentId: '1', homeTeamId: `h${id}`, awayTeamId: `a${id}`, homeTeam: team(`h${id}`, 'Class 2017'), awayTeam: team(`a${id}`, 'Class 2016'),
  startTime: `${night}T19:00:00+10:00`, status: 'live', homeScore: 30, awayScore: 28, division: 'Maroon', phase: 'pool', bracketRound: null,
  streamUrl: null, ticketUrl: null, venue: 'The Jungle', notes: null, bracketCode: null, ...change,
}) as Game
const tonight: TonightPayload = {
  tournament: null, date: night, scheduledDates: [night], requestedDate: night, resolvedDate: night, nextScheduledDate: null, isRestDay: false,
  games: [game('1')], linkedCampaignEvents: [], sponsors: [], lastUpdatedAt: null, alerts: [], gameDayNote: null, updates: [], predictionPolls: [],
}
const openToday = () => render(<MemoryRouter initialEntries={[`/today?date=${night}`]}><TodayPage /></MemoryRouter>)
const scores = () => [...document.querySelectorAll('.game-side')].map((side) => side.textContent)
const after = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

it('keeps scores moving when every answer takes 12 seconds', async () => {
  vi.useFakeTimers()
  let score = 20
  vi.spyOn(api, 'publicToday').mockImplementation(() => new Promise((resolve) => {
    score += 2
    const now = score
    window.setTimeout(() => resolve({ ...tonight, games: [game('1', { homeScore: now, awayScore: 10 })] }), 12_000)
  }))
  openToday()
  await after(12_000)
  expect(scores().join()).toContain('22')
  await after(22_000)
  expect(scores().join()).toContain('24')
  await after(22_000)
  expect(scores().join()).toContain('26')
})

const home = {
  siteMode: { ...offlineSiteMode, tournament, mode: 'fundraising', hostCampaign: null, sections: { ...offlineSiteMode.sections, fundraisers: true } },
  tournament, championRecords: [], upcomingOrLiveTournament: tournament, latestResultsTournament: null, hostYear,
  todayGames: [], liveGames: [], latestNews: [], gameDayNote: null, predictionPolls: [],
}

it('Home offers a retry when it never loaded, and tries again by itself', async () => {
  vi.useFakeTimers()
  const load = vi.spyOn(api, 'publicHome').mockRejectedValue(new Error('Offline'))
  render(<MemoryRouter><HomePage /></MemoryRouter>)
  await after(0)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await after(0)
  expect(load).toHaveBeenCalledTimes(2)
  load.mockResolvedValue(home as never)
  await after(16_000)
  expect(screen.getByText('$4,200')).toBeInTheDocument()
})

it('says the server is down once, not twice', async () => {
  vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({ status: 'unavailable', isUnavailable: true, isChecking: false, retry: vi.fn() } as never)
  vi.spyOn(api, 'publicHome').mockRejectedValue(new Error('Offline'))
  render(<MemoryRouter><SiteModeProvider><Routes><Route element={<PublicLayout />}><Route index element={<HomePage />} /></Route></Routes></SiteModeProvider></MemoryRouter>)
  expect(await screen.findByText('Dates didn’t load')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1)
})

it('never turns a missing score into a zero', async () => {
  const { awayScore: _, ...half } = game('1')
  vi.spyOn(api, 'publicToday').mockResolvedValue({ ...tonight, games: [half as Game] })
  openToday()
  await screen.findByText('Live')
  expect(scores()).toEqual(['2016', '2017'])
})

it('shows standings without coverage, and tickets without HåfaPass details', async () => {
  vi.spyOn(api, 'publicStandings').mockResolvedValue({ tournament: { ...tournament, year: 2031 }, standings: [], divisions: [] } as never)
  render(<MemoryRouter><StandingsPage /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: '2031 standings' })).toBeInTheDocument()
  expect(screen.queryByText(/pool games are final/)).toBeNull()
  cleanup()
  vi.spyOn(api, 'publicTickets').mockResolvedValue({ tournament: null, campaign: { slug: 'x', title: 'X', allTicketsUrl: null }, passes: [], gameNights: [], otherEvents: [], fundraiserEvents: [], doorInfo: null } as never)
  render(<MemoryRouter><TicketsPage /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: /Game tickets aren’t/ })).toBeInTheDocument()
})

it('looks for game listings again even when a finished fundraiser is on file', async () => {
  vi.useFakeTimers()
  const load = vi.spyOn(api, 'publicTickets').mockResolvedValue({
    tournament: null, campaign: { slug: 'x', title: 'X', allTicketsUrl: null }, hafapass: { available: false, stale: false, fetchedAt: null }, passes: [], gameNights: [], otherEvents: [],
    fundraiserEvents: [{ id: '1', title: 'Two Pints', status: 'completed', kind: 'fundraiser' }], doorInfo: { venue: 'The Jungle' },
  } as never)
  render(<MemoryRouter><TicketsPage /></MemoryRouter>)
  await after(0)
  await after(3_000)
  expect(load).toHaveBeenCalledTimes(2)
})

it('keeps a third-place game that shares its night with the final', () => {
  const open = { homeTeam: undefined, awayTeam: undefined, homeScore: null, awayScore: null, status: 'scheduled' as const, phase: 'playoff' as const, division: 'Gold' }
  const final = game('9', { phase: 'playoff', bracketRound: 'final', division: 'Gold', status: 'final' })
  const kept = (games: Game[]) => withoutFilledSlots(games).map(({ id }) => id)
  expect(kept([final, game('8', { ...open, bracketRound: 'third_place' })])).toEqual(['9', '8'])
  expect(kept([final, game('8', { ...open, bracketRound: null })])).toEqual(['9', '8'])
  expect(kept([final, game('8', { ...open, bracketRound: 'final' })])).toEqual(['9'])
})

it.each([
  ['before anyone has won', []],
  ['with one division’s champion already crowned', [{ ...staticChampionRecords()[0], id: '901', year: 2090, bracket: 'maroon' as const, primary: true, championLabel: 'Class of 2013', championKey: '13', championComponents: ['13'], score: '61-49' }]],
])('shows the table during play %s, and how much of it is in', async (_, championRecords) => {
  const season = { ...tournament, status: 'live' as const }
  vi.spyOn(api, 'publicChampions').mockResolvedValue({ championRecords, titleCounts: [], entryTitleCounts: [] })
  const inMaroon = (id: string, name: string) => ({ ...team(id, name), divisionId: 'maroon' })
  const [home, away] = [inMaroon('h1', 'Class 2017'), inMaroon('a1', 'Class 2016')]
  const sides = { homeTeam: home, awayTeam: away, homeTeamId: 'h1', awayTeamId: 'a1' }
  const scoreCoverage = { scoredGames: 1, totalGames: 2, percent: 50, scoredPoolGames: 1, totalPoolGames: 2 }
  const standings = [{ id: 's1', team: home, wins: 1, losses: 0, pointDifferential: 2, rank: 1 }, { id: 's2', team: away, wins: 0, losses: 1, pointDifferential: -2, rank: 2 }]
  vi.spyOn(api, 'publicSchedule').mockResolvedValue({ tournament: season, games: [game('1', { ...sides, status: 'final' }), game('2', { ...sides, status: 'scheduled', homeScore: null, awayScore: null, startTime: '2090-07-09T19:00:00+10:00' })] } as never)
  vi.spyOn(api, 'publicStandings').mockResolvedValue({ tournament: season, scoreCoverage, divisions: ['Maroon'], standings,
    divisionStandings: [{ division: { id: 'maroon', name: 'Maroon', slug: 'maroon', position: 1 }, scoreCoverage, standings }] } as never)
  vi.spyOn(api, 'publicArticles').mockResolvedValue({ tournament: season, articles: [] } as never)
  vi.spyOn(api, 'publicMedia').mockResolvedValue({ tournament: season, mediaAssets: [] })
  vi.spyOn(api, 'publicSponsors').mockResolvedValue({ tournament: season, sponsors: [] })
  render(<MemoryRouter initialEntries={['/history/2090']}><Routes><Route path="/history/:year" element={<HistoryDetailPage />} /></Routes></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Pool standings' })).toBeInTheDocument()
  expect(screen.getByText('1 of 2 pool games are final.')).toBeInTheDocument()
})

function openClass(path: string, answer: object | ApiError) {
  const load = vi.spyOn(api, 'publicClass')
  if (answer instanceof ApiError) load.mockRejectedValue(answer)
  else load.mockResolvedValue({ titleRecords: [], relatedTitleRecords: [], teams: [], standings: [], games: [], articles: [], ...answer } as never)
  render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/classes/:classKey" element={<ClassProfilePage />} /></Routes></MemoryRouter>)
}

it('shows a class its story even when it has no games on file', async () => {
  const upset = { id: '9', title: "Class of '65 scores upset in Father Duenas tournament", source: 'Guam Daily Post', url: 'https://example.com/65', excerpt: null, imageUrl: null, publishedAt: '2014-07-18T10:00:00+10:00', tournamentYear: 2014 }
  const stories = vi.spyOn(api, 'publicArticles').mockResolvedValue({ tournament: null, articles: [upset] } as never)
  openClass('/classes/65', new ApiError('Not found', 404, {}))
  expect(await screen.findByText(upset.title)).toBeInTheDocument()
  expect(screen.queryByText(/on file for/)).toBeNull()
  cleanup()
  stories.mockResolvedValue({ tournament: null, articles: [] } as never)
  openClass('/classes/66', new ApiError('Not found', 404, {}))
  expect(await screen.findByText(/No scores are on file for the Class of 1966 yet/)).toBeInTheDocument()
})

it.each([['MMX', '10', 'Class of 2010'], ['AD7', '87', 'Class of 1987']])('opens a saved link to %s as its class', async (link, classKey, name) => {
  vi.spyOn(api, 'publicChampions').mockResolvedValue({ championRecords: [], titleCounts: [], entryTitleCounts: [] })
  openClass(`/classes/${link}`, { classProfile: { classKey } })
  expect(screen.queryByText('Class not found')).toBeNull()
  expect(await screen.findByRole('heading', { name, level: 1 })).toBeInTheDocument()
  expect(document.title).toBe(`${name} | FD Alumni Basketball`)
})

it('only says a class isn’t there when the server says so', async () => {
  vi.spyOn(api, 'publicChampions').mockResolvedValue({ championRecords: [], titleCounts: [], entryTitleCounts: [] })
  openClass('/classes/nobody', new ApiError('Class archive not found', 404, {}))
  expect(await screen.findByRole('heading', { name: 'Class not found' })).toBeInTheDocument()
  cleanup()
  openClass('/classes/somebody', new ApiError('Down', 503, {}))
  expect(await screen.findByRole('heading', { name: 'This class didn’t load' })).toBeInTheDocument()
})

it('asks for 430-5 by its classes, because the server reads the name as two numbers', async () => {
  vi.spyOn(api, 'publicChampions').mockResolvedValue({ championRecords: [], titleCounts: [], entryTitleCounts: [] })
  vi.spyOn(api, 'publicArticles').mockResolvedValue({ tournament: null, articles: [
    { id: '1', title: '430-5, 06 PICK UP WEEKEND PLAYOFF WINS', source: 'Guam Sports Network', url: 'https://example.com/430', excerpt: null, imageUrl: null, publishedAt: '2018-07-16T10:00:00+10:00', tournamentYear: 2018 },
  ] } as never)
  openClass('/classes/430-5', { classProfile: { classKey: '90/93/94/95' } })
  expect(await screen.findByRole('heading', { name: 'Class of 1990/93/94/95', level: 1 })).toBeInTheDocument()
  expect(vi.mocked(api.publicClass).mock.calls).toEqual([['90-93-94-95']])
  expect(await screen.findByText(/Pick up weekend playoff wins/i)).toBeInTheDocument()
})

it('says which part of a class page didn’t load, and tries only that again', async () => {
  const down = new ApiError('Down', 503, {})
  const champions = vi.spyOn(api, 'publicChampions').mockRejectedValue(down)
  const stories = vi.spyOn(api, 'publicArticles').mockRejectedValue(down)
  openClass('/classes/66', { classProfile: { classKey: '66' } })
  expect(await screen.findByText('Championship results and stories for this class didn’t load.')).toBeInTheDocument()
  expect(screen.queryByText(/No scores are on file/)).toBeNull()

  champions.mockResolvedValue({ championRecords: [], titleCounts: [], entryTitleCounts: [] })
  stories.mockResolvedValue({ tournament: null, articles: [] } as never)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /try again/i })) })
  expect(screen.queryByText(/didn’t load/)).toBeNull()
  expect([champions, stories, vi.mocked(api.publicClass)].map((read) => read.mock.calls.length)).toEqual([2, 2, 1])
})

it('credits a class with a final it lost this year', async () => {
  const [record] = staticChampionRecords()
  vi.spyOn(api, 'publicChampions').mockResolvedValue({ championRecords: [{ ...record, id: '900', year: 2027, bracket: 'maroon', primary: true, championLabel: 'Class of 2013', championKey: '13', championComponents: ['13'], runnerUpLabel: 'Class of 2017', runnerUpKey: '17', score: '61-49' }], titleCounts: [], entryTitleCounts: [] })
  openClass('/classes/17', { classProfile: { classKey: '17' } })
  expect(await screen.findByText(/Runner-up to 2013, 61–49/)).toBeInTheDocument()
})

it('keeps the rest-day message when a sponsor is listed', async () => {
  vi.spyOn(api, 'publicToday').mockResolvedValue({ ...tonight, games: [], isRestDay: true, nextScheduledDate: '2032-07-05', sponsors: [{ id: '1', name: 'Antigu Brewery', tier: 'gold', targetUrl: null, logoUrl: null }] } as never)
  openToday()
  expect(await screen.findByRole('heading', { name: 'Rest day. No games.' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Next game night/ })).toBeInTheDocument()
  expect(screen.getByText('Antigu Brewery')).toBeInTheDocument()
})
