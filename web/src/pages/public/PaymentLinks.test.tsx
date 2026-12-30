import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { SiteModeProvider } from '../../contexts/SiteModeContext'
import * as backendHook from '../../hooks/useBackendAvailability'
import { offlineSiteMode } from '../../lib/siteMode'
import type { HafapassEventSummary, HostYearResponse, PublicCampaignEvent, PublicTicketsResponse } from '../../lib/types'
import { campaign, hafapass, hafapassEvent, hostYear, tournament, upcomingEvent } from '../../test/fundraiserFixtures'
import { inSeason } from '../../test/season'
import { FundraiserDetailPage } from './FundraiserDetailPage'
import { HomePage } from './HomePage'
import { HostYearPage } from './HostYearPage'
import { SponsorsPage } from './SponsorsPage'
import { TicketsPage } from './TicketsPage'

/** Every way a page could ask for money when it shouldn't. */

const worker = (value: unknown) => Object.defineProperty(navigator, 'serviceWorker', { value, configurable: true })
beforeEach(() => {
  window.localStorage.clear()
  inSeason()
})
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

  container.controller = { scriptURL: 'https://fd-alumni.shimizu-technology.com/sw.js?v=6' }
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
  vi.spyOn(api, 'publicHostYear').mockResolvedValue(hostYear)
  vi.spyOn(api, 'publicTickets').mockResolvedValue({
    tournament, campaign, hafapass: { available: true, stale: false, fetchedAt: null }, passes: [], gameNights: [], otherEvents: [],
    doorInfo: { venue: 'The Jungle', doorsOpenNote: '', paymentNote: '', reentryNote: '', tournamentYear: null }, fundraiserEvents: [], ...over,
  } as unknown as PublicTicketsResponse)
  render(<MemoryRouter><TicketsPage /></MemoryRouter>)
}

const HP = 'https://hafapass.shimizu-technology.com/events/x'
const hour = (from: number) => new Date(Date.now() + from * 3_600_000).toISOString()

it.each([
  ['upcoming', { ticketState: 'upcoming', buyUrl: HP }],
  ['sold out', { ticketState: 'sold_out', buyUrl: HP }],
  ['ended', { ticketState: 'sales_ended', buyUrl: HP }],
  ['out of date', { stale: true, buyUrl: HP }],
  ['on sale, though the list can’t say until when', { ticketState: 'on_sale', buyUrl: HP, minAllInPriceCents: 2500, endsAt: hour(24) }],
])('Tickets sends a host class event whose listing is %s to its own page, because the address can be another event’s', async (_, over) => {
  openTickets({ fundraiserEvents: [item('7', { status: 'open', ...over })] })
  expect(await screen.findByRole('link', { name: 'Event details' })).toHaveAttribute('href', '/fundraisers/7')
  expect(screen.queryByRole('link', { name: /HåfaPass/ })).toBeNull()
  expect(document.querySelector(`a[href="${HP}"]`)).toBeNull()
  expect(asks()).toEqual([])
  expect(screen.queryByText(/\$25/)).toBeNull()
})

it.each([
  ['planned', { status: 'planned' }], ['sold out by hand', { status: 'sold_out' }], ['open', { status: 'open' }],
])('Tickets keeps an organizers’ address off a fundraiser that is %s, because the list can’t say whose it is', async (_, over) => {
  openTickets({ fundraiserEvents: [item('7', over)] })
  expect(await screen.findByRole('link', { name: 'Event details' })).toHaveAttribute('href', '/fundraisers/7')
  expect(document.querySelector('a[href^="https://tickets.example.com"]')).toBeNull()
})

it('Tickets sells what is only on HåfaPass, until its end', async () => {
  const listed = { ticketState: 'on_sale', buyUrl: HP, minAllInPriceCents: 2500 }
  openTickets({ fundraiserEvents: [item('hp-7', { ...listed, status: 'open', endsAt: hour(1) })] })
  expect(await screen.findByRole('link', { name: 'Buy tickets' })).toHaveAttribute('href', HP)
  expect(screen.getByText('From $25')).toBeInTheDocument()
})

function openFundraiser(change: Partial<PublicCampaignEvent>, listing: Partial<HafapassEventSummary> | null, status: 'active' | 'archived' = 'active', golfUrl: string | null = null) {
  vi.spyOn(api, 'publicFundraiser').mockResolvedValue({ event: { ...upcomingEvent, ctaLabel: 'Buy your seat', ...change, hafapass: listing && { ...hafapassEvent, ...listing } }, campaign: { ...campaign, status, golfUrl }, hafapass })
  render(<MemoryRouter initialEntries={['/fundraisers/20']}><Routes><Route path="/fundraisers/:id" element={<FundraiserDetailPage />} /></Routes></MemoryRouter>)
}

it.each([
  ['upcoming', { ticketState: 'upcoming' as const }, 'active' as const],
  ['ended', { ticketState: 'sales_ended' as const }, 'active' as const],
  ['sold out', { ticketState: 'sold_out' as const }, 'active' as const],
  ['from an archived year', { ticketState: 'on_sale' as const }, 'archived' as const],
])('the fundraiser page has no ticket link when sales are %s', async (_, listing, status) => {
  openFundraiser({}, listing, status)
  await screen.findByRole('heading', { name: 'Alumni dinner' })
  expect(asks()).toEqual([])
  expect(listed()).toBeNull()
  expect(screen.queryByText('Tickets on sale')).toBeNull()
})

it('uses the organizers’ words once it is on sale', async () => {
  openFundraiser({}, { ticketState: 'on_sale' })
  expect(await screen.findByRole('link', { name: 'Buy your seat' })).toHaveAttribute('href', hafapassEvent.buyUrl)
})

const own = { hafapassEventId: null, externalUrl: 'https://pay.example.com' }
const listed = () => document.querySelector(`a[href="${hafapassEvent.buyUrl}"]`)
const oldAddress = () => document.querySelector('a[href^="https://pay.example.com"]')

it.each([
  ['its listing has no address', { ...own }, { buyUrl: null, ticketState: null }],
  ['its listing closed', { ...own }, { buyUrl: null, ticketState: 'sales_ended' as const }],
  ['its listing is missing from the answer', { ...own, hafapassEventId: 'hp-1' }, null],
  ['its listing is missing and it was linked by name', { ...own, hafapassEventSlug: 'dinner' }, null],
])('an event linked to HåfaPass never falls back to an older address when %s', async (_, change, listing) => {
  openFundraiser(change, listing)
  await screen.findByRole('heading', { name: 'Alumni dinner' })
  expect(asks()).toEqual([])
  expect(oldAddress()).toBeNull()
  expect(screen.queryByText('Tickets on sale')).toBeNull()
})

it.each([
  ['HåfaPass ends first', { endsAt: hour(24) }, { endsAt: hour(-1) }],
  ['the hub ends first', { endsAt: hour(-1) }, { endsAt: hour(24) }],
  ['it sold out before it ended', { endsAt: hour(24) }, { endsAt: hour(-1), ticketState: 'sold_out' as const }],
])('the earlier end closes a sale: %s', async (_, change, listing) => {
  openFundraiser({ startsAt: hour(-3), ...change }, { ticketState: 'on_sale', ...listing })
  await screen.findByRole('heading', { name: 'Alumni dinner' })
  expect(asks()).toEqual([])
  expect(listed()).toBeNull()
  expect(screen.queryByText('Tickets on sale')).toBeNull()
  expect(screen.queryByText(/\$25/)).toBeNull()
})

it.each([
  ['sales_ended', 'Sales ended'], ['on_sale', 'Sales ended'], ['sold_out', 'Sold out'],
] as const)('a HåfaPass row past its end shows no price when it says %s', async (ticketState, label) => {
  openTickets({ passes: [{ ...hafapassEvent, isPass: true, ticketState, endsAt: hour(-1) }] })
  expect(await screen.findByText(label)).toBeInTheDocument()
  expect(asks()).toEqual([])
  expect(screen.queryByText(/\$25/)).toBeNull()
})

it.each([
  ['open', { status: 'open' as const }, 'active' as const, ['Buy your seat ']],
  ['only planned', { status: 'planned' as const }, 'active' as const, []],
  ['sold out', { status: 'sold_out' as const }, 'active' as const, []],
  ['over', { status: 'open' as const, startsAt: hour(-48), endsAt: hour(-40) }, 'active' as const, []],
  ['from an archived year', { status: 'open' as const }, 'archived' as const, []],
])('the organizers’ own ticket page is linked only while it sells: %s', async (_, change, status, links) => {
  openFundraiser({ ...own, ...change }, null, status)
  await screen.findByRole('heading', { name: 'Alumni dinner' })
  expect([...document.querySelectorAll('a[href^="https://pay.example.com"]')].map((link) => link.textContent)).toEqual(links)
  expect(screen.queryByText(/Visit the event website/)).toBeNull()
})

it('keeps the golf site on a planned golf event', async () => {
  openFundraiser({ ...own, kind: 'golf', status: 'planned' }, null, 'active', 'https://golf.example.com')
  expect(await screen.findByRole('link', { name: 'Golf tournament site' })).toHaveAttribute('href', 'https://golf.example.com/')
  expect(oldAddress()).toBeNull()
})

/** A page left open, and what happens to the organizers' payment links after that. */

const homeOf = (hostYearNow: HostYearResponse) => ({ ...home, hostYear: hostYearNow }) as never
const paused: HostYearResponse = { ...hostYear, campaign: { ...campaign, donationUrl: null }, events: [] }
const show = (page: React.ReactNode, at = '/', path = '*') => render(<MemoryRouter initialEntries={[at]}><Routes><Route path={path} element={page} /></Routes></MemoryRouter>)
const never = () => new Promise<never>(() => undefined)
const signal = (name: 'online' | 'offline') => act(async () => { window.dispatchEvent(new Event(name)) })
const reopen = (persisted = true) => act(async () => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted })) })
/** Leave the tab for `ms`, then look at it again. */
const away = async (ms: number) => {
  const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  const now = Date.now()
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + ms)
  seen.mockReturnValue('visible')
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  clock.mockRestore()
}

const manual = { ...upcomingEvent, ...own, hafapass: null, externalUrl: 'https://example.com/pay' }
const sponsors = () => {
  // This one is about the layout's own reads.
  vi.restoreAllMocks()
  vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({ status: 'available' } as never)
  vi.spyOn(api, 'publicSponsors').mockResolvedValue({ tournament: null, sponsors: [] } as never)
  const read = vi.spyOn(api, 'publicSiteMode').mockResolvedValue({ siteMode: home.siteMode } as never)
  show(<SiteModeProvider><SponsorsPage /></SiteModeProvider>, '/sponsors')
  return read
}
const pages = {
  Home: () => { const read = vi.spyOn(api, 'publicHome').mockResolvedValue(homeOf({ ...hostYear, events: [manual] })); show(<HomePage />); return read },
  'the host class page': () => { const read = vi.spyOn(api, 'publicHostYear').mockResolvedValue(hostYear); show(<HostYearPage />); return read },
  'a fundraiser': () => { const read = vi.spyOn(api, 'publicFundraiser').mockResolvedValue({ event: manual, campaign, hafapass }); show(<FundraiserDetailPage />, '/fundraisers/20', '/fundraisers/:id'); return read },
}
/** Anything on the page that leads to the organizers' own payment pages. */
const payable = () => document.querySelectorAll('a[href^="https://example.com/"]').length
const inert = () => document.querySelectorAll('a[aria-disabled="true"]:not([href])').length
/** Links on the page, and its listeners in place. */
const settled = async () => {
  await waitFor(() => expect(payable()).toBeGreaterThan(0))
  await act(async () => undefined)
}

describe.each(Object.entries(pages))('%s', (_, open) => {
  it('has plain links to pay while it is open', async () => {
    open()
    await settled()
    expect(inert()).toBe(0)
  })

  it.each([
    ['the phone reconnects', async () => { await signal('offline'); expect(payable()).toBe(0); await signal('online') }],
    ['Back brings the page out of storage', () => reopen()],
    ['someone returns to the tab', () => away(61_000)],
  ])('can’t be paid from when %s, until the server answers again', async (__, returns) => {
    const read = open()
    await settled()
    const links = payable()
    let answer: (value: unknown) => void = () => undefined
    const last = await read.mock.results[0].value
    read.mockImplementation((() => new Promise((resolve) => { answer = resolve })) as never)
    await returns()
    expect(payable()).toBe(0)
    // The buttons hold their place while it asks, so the page doesn't jump.
    expect(inert()).toBe(links)

    await act(async () => { answer(last) })
    expect(payable()).toBe(links)
    expect(inert()).toBe(0)
  })

  it('stays shut when the server can’t be asked', async () => {
    const read = open()
    await settled()
    read.mockRejectedValue(new Error('Gym signal lost'))
    await signal('offline')
    await signal('online')
    expect(payable() + inert()).toBe(0)
  })

  it('notices within two minutes that organizers closed it, with nobody touching the page', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const read = open()
    await settled()
    const last = await read.mock.results[0].value as { event?: object }
    read.mockResolvedValue((last.event ? { ...last, event: { ...last.event, status: 'sold_out' } } : 'siteMode' in last ? homeOf(paused) : paused) as never)
    await act(async () => { await vi.advanceTimersByTimeAsync(121_000) })
    expect(payable() + inert()).toBe(0)
  })
})

it('trusts only an answer asked for after the last break, and asks again until it has one', async () => {
  const answers: ((value: unknown) => void)[] = []
  vi.spyOn(api, 'publicHome').mockImplementation((() => new Promise((resolve) => { answers.push(resolve) })) as never)
  show(<HomePage />)
  const open = homeOf({ ...hostYear, events: [manual] })
  const answer = (index: number) => act(async () => { answers[index](open) })
  await signal('online')
  await answer(0)
  expect(payable()).toBe(0)
  // It breaks once more while the second answer is on its way.
  await signal('offline')
  await signal('online')
  await answer(1)
  expect(payable()).toBe(0)
  await answer(2)
  expect(payable()).toBeGreaterThan(0)
  expect(answers).toHaveLength(3)
})

it('reads again when a tab that lost its connection in the background comes back', async () => {
  const read = pages.Home()
  await screen.findByText('$4,200')
  const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  await signal('offline')
  await signal('online')
  expect(read).toHaveBeenCalledTimes(1)
  expect(payable()).toBe(0)

  read.mockResolvedValue(homeOf(paused))
  hidden.mockReturnValue('visible')
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(read).toHaveBeenCalledTimes(2)
  expect(payable()).toBe(0)
  expect(screen.getByText(/Online giving isn’t open right now/)).toBeInTheDocument()
})

it('Sponsors stops asking while the phone is offline', async () => {
  const read = sponsors()
  await screen.findByRole('heading', { name: 'How to sponsor' })
  read.mockImplementation(never as never)
  await signal('offline')
  expect(screen.getByRole('heading', { name: 'We couldn’t check if sponsoring is open' })).toBeInTheDocument()
})

it('Sponsors doesn’t trust an answer that was already on its way when the connection broke', async () => {
  const read = sponsors()
  await screen.findByRole('heading', { name: 'How to sponsor' })
  const answers: (() => void)[] = []
  vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { answers.push(() => resolve(new Response(JSON.stringify({ siteMode: home.siteMode }), { status: 200, headers: { 'Content-Type': 'application/json' } }))) })))
  read.mockRestore()
  // Asked, then the signal goes, then the old answer lands.
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  await signal('offline')
  await act(async () => { answers[0]() })
  expect(await screen.findByRole('heading', { name: 'We couldn’t check if sponsoring is open' })).toBeInTheDocument()
})

it('reads the season again when the phone reopens a page it had put away, and not on an ordinary load', async () => {
  const read = sponsors()
  await screen.findByRole('heading', { name: 'How to sponsor' })
  await reopen(false)
  expect(read).toHaveBeenCalledTimes(1)
  read.mockResolvedValue({ siteMode: { ...home.siteMode, hostCampaign: { ...campaign, donationUrl: null, nextEvent: null } } } as never)
  await reopen()
  expect(read).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('heading', { name: 'Sponsoring isn’t open right now' })).toBeInTheDocument()
})
