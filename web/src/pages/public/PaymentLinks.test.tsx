import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { offlineSiteMode } from '../../lib/siteMode'
import type { HafapassEventSummary, HostYearResponse, PublicCampaignEvent, PublicTicketsResponse } from '../../lib/types'
import { campaign, hafapass, hafapassEvent, hostYear, tournament, upcomingEvent } from '../../test/fundraiserFixtures'
import { FundraiserDetailPage } from './FundraiserDetailPage'
import { HomePage } from './HomePage'
import { HostYearPage } from './HostYearPage'
import { TicketsPage } from './TicketsPage'

/** Every way a page could ask for money when it shouldn't. */

const worker = (value: unknown) => Object.defineProperty(navigator, 'serviceWorker', { value, configurable: true })
beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

const asks = () => screen.queryAllByRole('link', { name: /give online|sponsor the tournament|buy|get a pass|register/i }).map((link) => link.textContent)

function openHostYear(change: Partial<HostYearResponse['campaign']>, events = hostYear.events) {
  vi.spyOn(api, 'publicHostYear').mockResolvedValue({ ...hostYear, events, hafapass: { ...hostYear.hafapass, allTicketsUrl: 'https://hafapass.example.com/go/fd' }, campaign: { ...campaign, ...change } })
  render(<MemoryRouter initialEntries={['/host-year/alumni-host-year']}><Routes><Route path="/host-year/:slug" element={<HostYearPage />} /></Routes></MemoryRouter>)
}

it.each([
  ['archived', { status: 'archived' as const }],
  ['past its tournament', { tournament: { ...tournament, year: 2025, startDate: '2025-06-20', endDate: '2025-07-18' } }],
])('asks for nothing on a host year that is %s, and keeps the recap', async (_, change) => {
  openHostYear(change)
  expect(await screen.findByRole('heading', { name: 'What they raised.' })).toBeInTheDocument()
  expect(asks()).toEqual([])
  expect(screen.queryByRole('link', { name: /HåfaPass/ })).toBeNull()
  expect(screen.getByText(/Online giving isn’t open right now/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Alumni night/ })).toBeInTheDocument()
  expect(screen.getByText('See you at the next event.')).toBeInTheDocument()
  expect(screen.queryByText(/Tickets on sale/)).toBeNull()
})

it('still takes gifts for an open host year', async () => {
  openHostYear({ status: 'closing' })
  await screen.findByRole('heading', { name: 'Help paint the floor.' })
  expect(asks()).toEqual(['Give online ', 'Give online ', 'Sponsor the tournament '])
})

const home = {
  siteMode: { ...offlineSiteMode, tournament, mode: 'fundraising', hostCampaign: { ...campaign, nextEvent: null }, sections: { ...offlineSiteMode.sections, fundraisers: true } },
  tournament, championRecords: [], upcomingOrLiveTournament: tournament, latestResultsTournament: null, hostYear,
  todayGames: [], liveGames: [], latestNews: [], gameDayNote: null, predictionPolls: [],
}

function answerHome(headers: Record<string, string> = {}) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(home), { status: 200, headers: { 'Content-Type': 'application/json', ...headers } })))
  render(<MemoryRouter><HomePage /></MemoryRouter>)
}

it('offers payment links on Home from a fresh answer', async () => {
  answerHome()
  await screen.findByText('$4,200')
  expect(asks()).toEqual(['Buy tickets ', 'Give online ', 'Sponsor the tournament '])
})

it('drops them when the service worker answers with a saved copy', async () => {
  answerHome({ 'X-FD-Saved-Copy': '1' })
  await screen.findByText('$4,200')
  expect(asks()).toEqual([])
  expect(screen.getByText(/couldn’t check if online giving is open/)).toBeInTheDocument()
  expect(screen.getByText(/You’re seeing the last copy/)).toBeInTheDocument()
  expect(screen.queryByText(/Tickets on sale/)).toBeNull()
})

it('doesn’t trust a service worker from an older release until the new one takes over', async () => {
  const listeners: (() => void)[] = []
  const container = {
    controller: { scriptURL: 'https://fd-alumni.shimizu-technology.com/sw.js' },
    addEventListener: (_: string, run: () => void) => listeners.push(run), removeEventListener: () => undefined,
  }
  worker(container)
  answerHome()
  await screen.findByText('$4,200')
  expect(asks()).toEqual([])

  container.controller = { scriptURL: 'https://fd-alumni.shimizu-technology.com/sw.js?v=5' }
  await act(async () => { listeners.at(-1)?.() })
  await screen.findAllByRole('link', { name: 'Give online' })
  expect(asks()).toEqual(['Buy tickets ', 'Give online ', 'Sponsor the tournament '])
})

it('drops them when a refresh fails', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.spyOn(api, 'publicHome').mockResolvedValueOnce(home as never).mockRejectedValue(new Error('Gym signal lost'))
  render(<MemoryRouter><HomePage /></MemoryRouter>)
  await screen.findByText('$4,200')
  expect(asks()).toHaveLength(3)
  await act(async () => { await vi.advanceTimersByTimeAsync(121_000) })
  expect(asks()).toEqual([])
  expect(screen.getByText('$4,200')).toBeInTheDocument()
})

const item = (id: string, over: object) => ({
  id, title: `Event ${id}`, shortDescription: null, startsAt: null, endsAt: null, dateLabel: 'June 2090', venueName: null, kind: 'fundraiser', status: 'planned',
  ticketState: null, minAllInPriceCents: null, ticketTypes: [], availabilityLabel: null, buyUrl: 'https://tickets.example.com', ctaLabel: 'Buy tickets', stale: false, ...over,
})

function openTickets(over: object) {
  vi.spyOn(api, 'publicTickets').mockResolvedValue({
    tournament: null, campaign: null, hafapass: { available: true, stale: false, fetchedAt: null }, passes: [], gameNights: [], otherEvents: [],
    doorInfo: { venue: 'The Jungle', doorsOpenNote: '', paymentNote: '', reentryNote: '', tournamentYear: null }, fundraiserEvents: [], ...over,
  } as unknown as PublicTicketsResponse)
  render(<MemoryRouter><TicketsPage /></MemoryRouter>)
}

it.each([
  ['planned', { status: 'planned' }, 'Visit the event website'],
  ['sold out by hand', { status: 'sold_out' }, 'Visit the event website'],
  ['on HåfaPass but not listed there', { status: 'open', buyUrl: 'https://hafapass.shimizu-technology.com/events/x' }, 'View on HåfaPass'],
  ['upcoming', { status: 'open', ticketState: 'upcoming' }, 'View on HåfaPass'],
  ['sold out', { status: 'open', ticketState: 'sold_out' }, 'View on HåfaPass'],
  ['ended', { status: 'open', ticketState: 'sales_ended' }, 'View on HåfaPass'],
  ['out of date', { status: 'open', ticketState: 'on_sale', stale: true }, 'View on HåfaPass'],
])('Tickets doesn’t sell a fundraiser that is %s', async (_, over, label) => {
  openTickets({ fundraiserEvents: [item('7', over)] })
  expect(await screen.findByRole('link', { name: label })).not.toHaveClass('fd-btn')
  expect(asks()).toEqual([])
})

it.each([
  ['on sale on HåfaPass', { ticketState: 'on_sale' }],
  ['opened by organizers with their own link', { status: 'open' }],
])('Tickets sells a fundraiser that is %s', async (_, over) => {
  openTickets({ fundraiserEvents: [item('7', over)] })
  expect(await screen.findByRole('link', { name: 'Buy tickets' })).toHaveClass('fd-btn')
})

function openFundraiser(change: Partial<PublicCampaignEvent>, listing: Partial<HafapassEventSummary> | null, status: 'active' | 'archived' = 'active') {
  vi.spyOn(api, 'publicFundraiser').mockResolvedValue({ event: { ...upcomingEvent, ctaLabel: 'Buy your seat', ...change, hafapass: listing && { ...hafapassEvent, ...listing } }, campaign: { ...campaign, status }, hafapass })
  render(<MemoryRouter initialEntries={['/fundraisers/20']}><Routes><Route path="/fundraisers/:id" element={<FundraiserDetailPage />} /></Routes></MemoryRouter>)
}

it.each([
  ['upcoming', {}, { ticketState: 'upcoming' as const }, 'active' as const, 'View on HåfaPass'],
  ['ended', {}, { ticketState: 'sales_ended' as const }, 'active' as const, 'View on HåfaPass'],
  ['sold out', {}, { ticketState: 'sold_out' as const }, 'active' as const, 'View on HåfaPass'],
  ['only planned', { status: 'planned' as const, externalUrl: 'https://tickets.example.com' }, null, 'active' as const, 'Visit the event website'],
  ['from an archived year', {}, { ticketState: 'on_sale' as const }, 'archived' as const, 'View on HåfaPass'],
])('the fundraiser page ignores custom button text when sales are %s', async (_, change, listing, status, label) => {
  openFundraiser(change, listing, status)
  expect(await screen.findByRole('link', { name: label })).toBeInTheDocument()
  expect(asks()).toEqual([])
  expect(screen.queryByText('Tickets on sale')).toBeNull()
})

it('uses the organizers’ words once it is on sale', async () => {
  openFundraiser({}, { ticketState: 'on_sale' })
  expect(await screen.findByRole('link', { name: 'Buy your seat' })).toBeInTheDocument()
})
