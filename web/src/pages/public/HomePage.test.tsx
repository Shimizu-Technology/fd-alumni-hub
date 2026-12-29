import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { offlineSiteMode, type SiteModeName } from '../../lib/siteMode'
import { staticChampionRecords } from '../../lib/staticChampions'
import type { Game, HomeHostCampaignSummary } from '../../lib/types'
import { campaign, hostYear, tournament, upcomingEvent } from '../../test/fundraiserFixtures'
import { HomePage } from './HomePage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.localStorage.clear()
})

const hostCampaign: HomeHostCampaignSummary = { ...campaign, nextEvent: upcomingEvent }

function mockHome(mode: SiteModeName, payload: Partial<Awaited<ReturnType<typeof api.publicHome>>> = {}) {
  return vi.spyOn(api, 'publicHome').mockResolvedValue({
    siteMode: { ...offlineSiteMode, tournament, mode, hostCampaign, sections: {
      ...offlineSiteMode.sections, fundraisers: true,
      schedule: mode === 'schedule_ready', teams: mode === 'schedule_ready', tickets: mode === 'schedule_ready',
      tonight: mode === 'tournament_live', recap: mode === 'tournament_recap',
    } },
    tournament, championRecords: [], upcomingOrLiveTournament: tournament, latestResultsTournament: null,
    todayGames: [], liveGames: [], latestNews: [], gameDayNote: null, predictionPolls: [],
    ...payload,
  })
}

function open() {
  render(<MemoryRouter><HomePage /></MemoryRouter>)
}

function makeGame(id: string, status: Game['status'], awayName: string, homeName: string): Game {
  return {
    id, tournamentId: '1', homeTeamId: `h-${id}`, awayTeamId: `a-${id}`,
    homeTeam: { id: `h-${id}`, divisionId: 'div-maroon', displayName: homeName, division: 'Maroon', classYearLabel: homeName, classCohorts: [] },
    awayTeam: { id: `a-${id}`, divisionId: 'div-maroon', displayName: awayName, division: 'Maroon', classYearLabel: awayName, classCohorts: [] },
    status, startTime: '2090-07-08T09:00:00Z', venue: 'FD Jungle',
    homeScore: status === 'scheduled' ? null : 50, awayScore: status === 'scheduled' ? null : 48,
    streamUrl: null, ticketUrl: null, notes: null, division: 'Maroon', bracketCode: null,
  }
}

const main = () => within(document.querySelector<HTMLElement>('.home-hero, .scoreboard')!)

it('opens the off season with dates, the class finder, the host class and the court', async () => {
  const home = mockHome('fundraising', { hostYear })
  const standalone = vi.spyOn(api, 'publicHostYear')
  open()

  expect(await screen.findByText('$4,200')).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/See you in The.Jungle\./)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Raised $4,200 of $30,000')
  expect(screen.getByRole('heading', { name: 'Find your class' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Alumni dinner/ })).toHaveAttribute('href', '/fundraisers/20')
  expect(screen.getByRole('link', { name: 'Give online' })).toHaveAttribute('href', 'https://example.com/donate')
  expect(screen.getByRole('heading', { name: 'Who won it' })).toBeInTheDocument()
  expect(home).toHaveBeenCalledTimes(1)
  expect(standalone).not.toHaveBeenCalled()
})

it('makes whatever is on sale the main button, and asks for nothing when nothing is', async () => {
  mockHome('fundraising', { hostYear })
  const { unmount } = render(<MemoryRouter><HomePage /></MemoryRouter>)
  expect(await screen.findByText('Open now: Alumni dinner')).toBeInTheDocument()
  expect(main().getByRole('link', { name: 'Buy tickets' })).toHaveAttribute('href', 'https://example.com/tickets')
  unmount()

  mockHome('fundraising', { hostYear: { ...hostYear, campaign: { ...campaign, donationUrl: null }, events: [] } })
  open()
  await screen.findByText('$4,200')
  expect(screen.queryByText(/Open now/)).toBeNull()
  expect(main().getAllByRole('link').map((link) => link.textContent)).toEqual(['Find your class', 'Meet the host class'])
  cleanup()

  mockHome('fundraising', { hostYear: { ...hostYear, campaign: { ...campaign, donationUrl: null }, events: hostYear.events.map((event) => ({ ...event, status: 'planned' as const, startsAt: null, endsAt: null, externalUrl: null, hafapass: null })) } })
  open()
  await screen.findByText('$4,200')
  expect(main().getAllByRole('link').map((link) => link.textContent)).toEqual(['Find your class', 'See the fundraisers'])
})

it('says dates are tentative instead of counting down to them', async () => {
  mockHome('fundraising', { hostYear: { ...hostYear, campaign: { ...campaign, countdownLabel: 'Tentative tournament dates' } } })
  open()
  expect(await screen.findByText('Tentative. FDMSAA sets the final dates.')).toBeInTheDocument()
  expect(screen.queryByText(/to tip-off/)).toBeNull()
})

it('leads with the schedule once it is published', async () => {
  mockHome('schedule_ready', { schedulePreview: [makeGame('1', 'scheduled', 'Class 2017', 'Class 2018')] })
  open()
  expect(await screen.findByRole('link', { name: 'See the schedule' })).toHaveAttribute('href', '/schedule')
  expect(screen.getByRole('link', { name: 'Tickets' })).toHaveAttribute('href', '/tickets')
  expect(screen.getByText(/days to tip-off/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '2017' })).toHaveAttribute('href', '/teams/a-1')
  expect(screen.getByRole('link', { name: 'See the fundraisers' })).toHaveAttribute('href', '/host-year/alumni-host-year')
})

it('turns into the scoreboard on game night, one row per game', async () => {
  const liveOne = makeGame('live-1', 'live', 'Class 2006', 'Class 2017')
  const liveTwo = makeGame('live-2', 'live', 'Class 2008', 'Class 2010')
  const todayGames = [liveOne, ...Array.from({ length: 6 }, (_, i) => makeGame(`scheduled-${i}`, 'scheduled', `Class ${2020 + i}`, 'Class 2016'))]
  mockHome('tournament_live', {
    liveGames: [liveOne, liveTwo], todayGames,
    gameDayNote: { id: 'note-1', tournamentId: '1', date: '2090-07-08', active: true,
      hostClass: null, foodMenu: null, announcement: null, sponsorShoutout: null,
      hostSpotlight: { hostClassLabel: 'Class of 2017' }, menuItems: [{ name: 'BBQ plates' }] },
    alerts: [{ id: 'alert-1', tournamentId: '1', severity: 'urgent', title: 'Parking update',
      message: 'Use the west lot.', active: true, startsAt: null, expiresAt: null }],
  })
  open()
  expect(await screen.findByRole('link', { name: 'Tonight’s full guide' })).toHaveAttribute('href', '/today')
  const rows = [...document.querySelectorAll('.scoreboard .game-row')]
  expect(rows).toHaveLength(8)
  expect(rows[0]).toHaveTextContent('Live')
  expect(rows[0]).toHaveTextContent('2006')
  expect(screen.getByRole('alert')).toHaveTextContent('Use the west lot.')
  expect(screen.getByText('BBQ plates')).toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).toBeNull()
})

it('names the champion after the final and keeps the host class', async () => {
  const record = { ...staticChampionRecords().find((champion) => champion.year === 2024 && champion.primary)!, year: 2090 }
  const fetch = mockHome('tournament_recap', { championRecords: [record] })
  const payload = await api.publicHome()
  fetch.mockResolvedValue({ ...payload, siteMode: { ...payload.siteMode, recap: {
    headline: 'From tip-off to the trophy', summary: 'A season to remember.', handoffBannerEnabled: true,
  } } })
  open()
  expect(await screen.findByRole('heading', { name: 'From tip-off to the trophy' })).toBeInTheDocument()
  expect(screen.getByText('2016/17 won it, 58–56 over 2013')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'See the 2090 tournament' })).toHaveAttribute('href', '/history/2090')
  expect(screen.getByRole('link', { name: 'See the fundraisers' })).toHaveAttribute('href', '/host-year/alumni-host-year')
  expect(screen.queryByText(/is hosting/)).toBeNull()
})

it('makes no claim about a champion that isn’t recorded yet', async () => {
  mockHome('tournament_recap')
  open()
  expect(await screen.findByRole('heading', { name: '2090 tournament is in the books.' })).toBeInTheDocument()
  expect(screen.queryByText(/won it[.,]/)).toBeNull()
})

it('still has champions and the class finder when the server is down', async () => {
  vi.spyOn(api, 'publicHome').mockRejectedValue(new Error('Offline'))
  open()
  expect(await screen.findByRole('heading', { name: 'Who won it' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Find your class' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Champions back to 1985' })).toHaveAttribute('href', '/history')
})

it('shows the night’s details early when organizers turn them on', async () => {
  const fetch = mockHome('schedule_ready', {
    gameDayNote: {
      id: 'note-2', tournamentId: '1', date: '2090-07-08', active: true,
      hostClass: null, foodMenu: null, announcement: null, sponsorShoutout: null,
      hostSpotlight: { hostClassLabel: 'Class of 2017' }, menuItems: [{ name: 'Red rice plates' }],
    },
  })
  const payload = await api.publicHome()
  fetch.mockResolvedValue({ ...payload, siteMode: { ...payload.siteMode, sections: { ...payload.siteMode.sections, tonight: true } } })
  open()
  expect(await screen.findByRole('heading', { name: 'Game night, July 8' })).toBeInTheDocument()
  expect(screen.getByText('Red rice plates')).toBeInTheDocument()
})
