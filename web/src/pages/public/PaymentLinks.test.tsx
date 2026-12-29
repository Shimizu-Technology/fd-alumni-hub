import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { SiteModeProvider } from '../../contexts/SiteModeContext'
import * as backendHook from '../../hooks/useBackendAvailability'
import { leave } from '../../lib/leave'
import { noteSource } from '../../lib/savedCopy'
import { offlineSiteMode } from '../../lib/siteMode'
import type { HafapassEventSummary, HostYearResponse, PublicCampaignEvent, PublicTicketsResponse } from '../../lib/types'
import { campaign, hafapass, hafapassEvent, hostYear, tournament, upcomingEvent } from '../../test/fundraiserFixtures'
import { FundraiserDetailPage } from './FundraiserDetailPage'
import { HomePage } from './HomePage'
import { HostYearPage } from './HostYearPage'
import { SponsorsPage } from './SponsorsPage'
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
  ['listed on HåfaPass without an address there', { status: 'open', ticketState: 'on_sale' }, 'Visit the event website'],
  ['upcoming', { status: 'open', buyUrl: 'https://hafapass.shimizu-technology.com/events/x', ticketState: 'upcoming' }, 'View on HåfaPass'],
  ['sold out', { status: 'open', buyUrl: 'https://hafapass.shimizu-technology.com/events/x', ticketState: 'sold_out' }, 'View on HåfaPass'],
  ['ended', { status: 'open', buyUrl: 'https://hafapass.shimizu-technology.com/events/x', ticketState: 'sales_ended' }, 'View on HåfaPass'],
  ['out of date', { status: 'open', buyUrl: 'https://hafapass.shimizu-technology.com/events/x', ticketState: 'on_sale', stale: true }, 'View on HåfaPass'],
])('Tickets doesn’t sell a fundraiser that is %s', async (_, over, label) => {
  openTickets({ fundraiserEvents: [item('7', over)] })
  expect(await screen.findByRole('link', { name: label })).not.toHaveClass('fd-btn')
  expect(asks()).toEqual([])
})

it.each([
  ['on sale on HåfaPass', { ticketState: 'on_sale', buyUrl: 'https://hafapass.shimizu-technology.com/events/x' }],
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

it.each([
  ['is matched to HåfaPass but has no address there', { externalUrl: 'https://example.com/signup' }, { buyUrl: null, ticketState: null }],
  ['closed on HåfaPass and kept the organizers’ link', { externalUrl: 'https://example.com/signup' }, { buyUrl: null, ticketState: 'sales_ended' as const }],
  ['ended on HåfaPass an hour ago', { startsAt: null }, { ticketState: 'on_sale' as const, endsAt: new Date(Date.now() - 3_600_000).toISOString() }],
])('the fundraiser page doesn’t sell an event that %s', async (_, change, listing) => {
  openFundraiser(change, listing)
  await screen.findByRole('heading', { name: 'Alumni dinner' })
  expect(asks()).toEqual([])
  expect(screen.queryByText('Tickets on sale')).toBeNull()
})

it('doesn’t sell a HåfaPass listing whose end has passed, or show its price', async () => {
  openTickets({ passes: [{ ...hafapassEvent, isPass: true, endsAt: new Date(Date.now() - 60_000).toISOString() }] })
  expect(await screen.findByText('Sales ended')).toBeInTheDocument()
  expect(asks()).toEqual([])
  expect(screen.queryByText(/\$25/)).toBeNull()
})

/** A page left open, and what happens to its payment links after that. */

const homeOf = (hostYearNow: HostYearResponse) => ({ ...home, hostYear: hostYearNow }) as never
const paused: HostYearResponse = { ...hostYear, campaign: { ...campaign, donationUrl: null }, events: [] }
const fundraiser = { event: { ...upcomingEvent, hafapass: hafapassEvent }, campaign, hafapass }
const ticketList = {
  tournament: null, campaign: null, hafapass: { available: true, stale: false, fetchedAt: null }, passes: [], gameNights: [hafapassEvent], otherEvents: [], fundraiserEvents: [],
  doorInfo: { venue: 'The Jungle', doorsOpenNote: '', paymentNote: '', reentryNote: '', tournamentYear: null },
} as unknown as PublicTicketsResponse
const show = (page: React.ReactNode, at = '/', path = '*') => render(<MemoryRouter initialEntries={[at]}><Routes><Route path={path} element={page} /></Routes></MemoryRouter>)
const never = () => new Promise<never>(() => undefined)
const signal = (name: 'online' | 'offline') => act(async () => { window.dispatchEvent(new Event(name)) })

const pages = {
  Home: () => { const read = vi.spyOn(api, 'publicHome').mockResolvedValue(home as never); show(<HomePage />); return read },
  'the host class page': () => { const read = vi.spyOn(api, 'publicHostYear').mockResolvedValue(hostYear); show(<HostYearPage />); return read },
  'a fundraiser': () => { const read = vi.spyOn(api, 'publicFundraiser').mockResolvedValue(fundraiser); show(<FundraiserDetailPage />, '/fundraisers/20', '/fundraisers/:id'); return read },
  Tickets: () => { const read = vi.spyOn(api, 'publicTickets').mockResolvedValue(ticketList); show(<TicketsPage />); return read },
  Sponsors: () => {
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({ status: 'available' } as never)
    vi.spyOn(api, 'publicSponsors').mockResolvedValue({ tournament: null, sponsors: [] } as never)
    const read = vi.spyOn(api, 'publicSiteMode').mockResolvedValue({ siteMode: home.siteMode } as never)
    show(<SiteModeProvider><SponsorsPage /></SiteModeProvider>, '/sponsors')
    return read
  },
}

it.each(Object.entries(pages))('%s drops its payment links the moment the phone goes offline, and waits for an answer after it returns', async (name, open) => {
  const read = open()
  // Sponsors has nothing to pay on the page itself: its ask is the "How to sponsor" part.
  const asking = () => (name === 'Sponsors' ? screen.queryAllByRole('heading', { name: 'How to sponsor' }) : asks()).length
  await waitFor(() => expect(asking()).toBeGreaterThan(0))

  read.mockImplementation(never as never)
  await signal('offline')
  expect(asking()).toBe(0)
  await signal('online')
  expect(asking()).toBe(0)
})

it('reads again when a tab that lost its connection in the background comes back', async () => {
  const read = pages.Home()
  await screen.findByText('$4,200')
  const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  await signal('offline')
  await signal('online')
  expect(read).toHaveBeenCalledTimes(1)
  expect(asks()).toEqual([])

  read.mockResolvedValue(homeOf(paused))
  hidden.mockReturnValue('visible')
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(read).toHaveBeenCalledTimes(2)
  expect(asks()).toEqual([])
  expect(screen.getByText(/Online giving isn’t open right now/)).toBeInTheDocument()
})

const tap = (name: string) => act(async () => { fireEvent.click(screen.getAllByRole('link', { name })[0]) })

it.each([
  ['Home', 'Buy tickets', 'https://example.com/tickets'],
  ['Home', 'Give online', 'https://example.com/donate'],
  ['the host class page', 'Give online', 'https://example.com/donate'],
  ['a fundraiser', 'Buy tickets', 'https://example.com/tickets'],
  ['Tickets', 'Buy tickets', 'https://example.com/tickets'],
] as const)('%s asks once more before “%s” opens', async (page, label, address) => {
  const go = vi.spyOn(leave, 'to').mockImplementation(() => undefined)
  const read = pages[page]()
  await screen.findAllByRole('link', { name: label })
  expect(screen.getAllByRole('link', { name: label })[0]).not.toHaveAttribute('href')
  await tap(label)
  expect(read).toHaveBeenCalledTimes(2)
  expect(go.mock.calls).toEqual([[address]])
})

it('goes nowhere when giving was paused while the page sat open, and says so', async () => {
  const go = vi.spyOn(leave, 'to').mockImplementation(() => undefined)
  const read = pages.Home()
  await screen.findByText('$4,200')
  read.mockResolvedValue(homeOf(paused))
  await tap('Give online')
  expect(go).not.toHaveBeenCalled()
  expect(asks()).toEqual([])
  expect(screen.getByText('That closed while this page was open.')).toBeInTheDocument()
})

it('goes to the address the server gives now, not the one the page opened with', async () => {
  const go = vi.spyOn(leave, 'to').mockImplementation(() => undefined)
  const read = pages['the host class page']()
  await screen.findAllByRole('link', { name: 'Give online' })
  read.mockResolvedValue({ ...hostYear, campaign: { ...campaign, donationUrl: 'https://example.com/new' } })
  await tap('Give online')
  expect(go.mock.calls).toEqual([['https://example.com/new']])
})

it('doesn’t swap a closed sale for a different one', async () => {
  const go = vi.spyOn(leave, 'to').mockImplementation(() => undefined)
  const read = pages.Home()
  await screen.findByText('$4,200')
  read.mockResolvedValue(homeOf({ ...hostYear, events: [{ ...upcomingEvent, id: '99' }] }))
  await tap('Buy tickets')
  expect(go).not.toHaveBeenCalled()
})

it.each([
  ['fails', () => Promise.reject(new Error('Gym signal lost'))],
  ['comes back as a saved copy', async () => {
    const saved = { ...home }
    noteSource(saved, '/public/home', new Response('', { headers: { 'X-FD-Saved-Copy': '1' } }), { olderWorker: false, asked: 0 })
    return saved
  }],
])('goes nowhere when the last check %s', async (_, answer) => {
  const go = vi.spyOn(leave, 'to').mockImplementation(() => undefined)
  const read = pages.Home()
  await screen.findByText('$4,200')
  read.mockImplementation(answer as never)
  await tap('Give online')
  expect(go).not.toHaveBeenCalled()
  expect(asks()).toEqual([])
  expect(screen.queryByText('That closed while this page was open.')).toBeNull()
  expect(screen.getByText(/couldn’t check if online giving is open/)).toBeInTheDocument()
})

it('goes nowhere when the connection drops during the check', async () => {
  const go = vi.spyOn(leave, 'to').mockImplementation(() => undefined)
  const read = pages.Home()
  await screen.findByText('$4,200')
  let answer: (value: unknown) => void = () => undefined
  read.mockImplementation((() => new Promise((resolve) => { answer = resolve })) as never)
  await tap('Give online')
  expect(screen.getByText('Checking…')).toBeInTheDocument()
  await signal('offline')
  await act(async () => { answer(home) })
  expect(go).not.toHaveBeenCalled()
})

it('reads the season again when the phone reopens a page it had put away, and not on an ordinary load', async () => {
  const read = pages.Sponsors()
  await screen.findByRole('heading', { name: 'How to sponsor' })
  const shown = (persisted: boolean) => act(async () => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted })) })
  await shown(false)
  expect(read).toHaveBeenCalledTimes(1)
  read.mockResolvedValue({ siteMode: { ...home.siteMode, hostCampaign: { ...campaign, donationUrl: null, nextEvent: null } } } as never)
  await shown(true)
  expect(read).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('heading', { name: 'Sponsoring isn’t open right now' })).toBeInTheDocument()
})
