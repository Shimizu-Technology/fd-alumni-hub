import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as siteModeContext from '../../contexts/SiteModeContext'
import { offlineSiteMode } from '../../lib/siteMode'
import type { Game, HafapassEventSummary, PublicCampaignEvent } from '../../lib/types'
import { campaign, completedEvent, hafapass, hafapassEvent, hostYear, tournament, upcomingEvent } from '../../test/fundraiserFixtures'
import { BracketPage } from './BracketPage'
import { ClassProfilePage } from './ClassProfilePage'
import { FundraiserDetailPage } from './FundraiserDetailPage'
import { HomePage } from './HomePage'
import { HistoryDetailPage } from './HistoryDetailPage'
import { HostYearPage } from './HostYearPage'
import { InfoPage } from './InfoPage'
import { SchedulePage } from './SchedulePage'
import { TeamProfilePage } from './TeamProfilePage'
import { TicketsPage } from './TicketsPage'
import { TodayPage } from './TodayPage'
import { WatchPage } from './WatchPage'

/** One rule for every link to pay or get a ticket, on every page that has one. */

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const door = 'https://old-checkout.example.com/'
const goto = 'https://hafapass.example.com/go/fd'
const team = (id: string, displayName: string) => ({ id, displayName, division: 'Maroon', classYearLabel: displayName, classCohorts: [] })
const game = {
  id: '1', tournamentId: '1', homeTeamId: 'h1', awayTeamId: 'a1', homeTeam: team('h1', 'Class 2017'), awayTeam: team('a1', 'Class 2016'),
  startTime: '2090-07-03T19:00:00+10:00', status: 'scheduled', homeScore: null, awayScore: null, division: 'Maroon', phase: 'pool', bracketRound: null,
  streamUrl: 'https://watch.example.com/1', ticketUrl: door, venue: 'The Jungle', notes: null, bracketCode: null,
} as unknown as Game

const homeWith = (mode: string, more: object) => ({
  siteMode: { ...offlineSiteMode, tournament, mode, schedulePublished: true, hostCampaign: { ...campaign, nextEvent: null }, sections: { ...offlineSiteMode.sections, fundraisers: true, schedule: true } },
  tournament, championRecords: [], upcomingOrLiveTournament: tournament, latestResultsTournament: null, hostYear,
  todayGames: [], liveGames: [], latestNews: [], gameDayNote: null, predictionPolls: [], ...more,
})
const schedule = { tournament, games: [game], teams: [], divisions: [], phases: [] }
const sale = { hafapass: { ...hostYear.hafapass, allTicketsUrl: goto } }
const tickets = {
  tournament, campaign: { ...campaign, allTicketsUrl: goto }, hafapass, passes: [{ ...hafapassEvent, isPass: true }], gameNights: [], otherEvents: [], fundraiserEvents: [],
  doorInfo: { venue: 'The Jungle', doorsOpenNote: '', paymentNote: '', reentryNote: '', tournamentYear: null },
}

type Answer = { body: unknown; saved?: boolean }
/** Every read of `path` gets `answer()`; the page's other reads stay empty. */
function open(path: RegExp, answer: () => Answer | Promise<Answer>, page: ReactElement, at = '/', route = '*') {
  const asked = vi.fn()
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const main = path.test(new URL(input, 'https://fd.example.com').pathname)
    if (main) asked()
    const { body, saved } = main ? await answer() : { body: {}, saved: false }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', ...(saved ? { 'X-FD-Saved-Copy': '1' } : {}) } })
  }))
  render(<MemoryRouter initialEntries={[at]}><Routes><Route path={route} element={page} /></Routes></MemoryRouter>)
  return asked
}

const signal = (name: 'online' | 'offline') => act(async () => { window.dispatchEvent(new Event(name)) })
const reopen = () => act(async () => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })) })
const away = async () => {
  const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000)
  seen.mockReturnValue('visible')
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  clock.mockRestore()
}
const settle = () => act(async () => undefined)

const gamePages: [string, RegExp, unknown, ReactElement, string?, string?][] = [
  ['Home', /\/home$/, homeWith('schedule_ready', { schedulePreview: [game] }), <HomePage />],
  ['the live scoreboard', /\/home$/, homeWith('tournament_live', { todayGames: [game] }), <HomePage />],
  ['Tonight', /\/today$/, { tournament, date: '2090-07-03', scheduledDates: [], isRestDay: false, games: [{ ...game, ticketUrl: null }], fallbackTicketUrl: door, linkedCampaignEvents: [], sponsors: [], alerts: [], gameDayNote: null, updates: [], predictionPolls: [] }, <TodayPage />, '/today?date=2090-07-03'],
  ['Schedule', /\/schedule$/, schedule, <SchedulePage />],
  ['a year still to come', /\/schedule$/, schedule, <HistoryDetailPage />, '/history/2090', '/history/:year'],
  ['Watch', /\/schedule$/, schedule, <WatchPage />],
  ['Bracket', /\/bracket$/, { tournament, divisions: [{ division: { id: '1', name: 'Maroon', slug: 'maroon', position: 1 }, rounds: [{ round: 'final', label: 'Championship', games: [game] }] }] }, <BracketPage />],
  ['a team', /\/teams\/h1$/, { team: { ...team('h1', 'Class 2017'), rosterEntries: [] }, tournament, standing: null, games: [game], articles: [], titleRecords: [] }, <TeamProfilePage />, '/teams/h1', '/teams/:teamId'],
  ['a class', /\/classes\/17$/, { titleRecords: [], relatedTitleRecords: [], teams: [], standings: [], games: [game], articles: [] }, <ClassProfilePage />, '/classes/17', '/classes/:classKey'],
  ['Info', /\/info$/, { tournament, infoGuide: { venueName: 'The Jungle', venueAddress: '', ticketSourceName: 'Old checkout', ticketSourceUrl: door, ticketSummary: 'Passes', doorInfo: 'East door', eligibilityHighlights: [], gameRuleHighlights: [], conductHighlights: [], bylawDisclaimer: 'Follow the bylaws.' } }, <InfoPage />],
]
/** What the layout says about the season: which year is on, and that tickets are up. */
const inSeason = (season: typeof tournament | null = tournament) => {
  const siteMode = { ...offlineSiteMode, tournament: season, sections: { ...offlineSiteMode.sections, tickets: true } }
  vi.spyOn(siteModeContext, 'useSiteMode').mockReturnValue({ siteMode, siteModeResolved: true } as never)
}
const typedIn = () => document.querySelectorAll(`a[href^="${door}"]`).length

describe.each(gamePages)('a ticket address typed in by organizers, on %s', (name, path, body, page, at, route) => {
  const loaded = () => name === 'Info' ? screen.findByText('East door') : waitFor(() => expect(document.querySelector('.game-side')).not.toBeNull())
  beforeEach(() => {
    if (/Info|class/.test(name)) inSeason()
  })

  it('is never linked from a saved copy', async () => {
    open(path, () => ({ body, saved: true }), page, at, route)
    await loaded()
    await settle()
    expect(typedIn()).toBe(0)
    expect(screen.queryByText(/^(Tickets|Tournament tickets)$/, { selector: '.game-extra *' })).toBeNull()
  })

  it('goes away when the phone loses touch, and is back once the server answers', async () => {
    let answer = (): Answer | Promise<Answer> => ({ body })
    const asked = open(path, () => answer(), page, at, route)
    await waitFor(() => expect(typedIn()).toBeGreaterThan(0))
    await settle()
    let reply: (value: Answer) => void = () => undefined
    answer = () => new Promise((resolve) => { reply = resolve })
    const before = asked.mock.calls.length
    await signal('offline')
    expect(typedIn()).toBe(0)
    await signal('online')
    expect(asked.mock.calls.length).toBeGreaterThan(before)
    expect(typedIn()).toBe(0)
    await act(async () => { reply({ body }) })
    await waitFor(() => expect(typedIn()).toBeGreaterThan(0))
  })
})

const listing = hafapassEvent.buyUrl!
const salePages: [string, RegExp, unknown, ReactElement, string, string?, string?][] = [
  ['Home', /\/home$/, homeWith('fundraising', {}), <HomePage />, listing],
  ['the host class page', /\/host-year/, { ...hostYear, ...sale }, <HostYearPage />, goto],
  ['a fundraiser', /\/fundraisers\/20$/, { event: upcomingEvent, campaign, hafapass }, <FundraiserDetailPage />, listing, '/fundraisers/20', '/fundraisers/:id'],
  ['Tickets', /\/tickets$/, tickets, <TicketsPage />, listing],
]
const claims = () => (document.body.textContent || '').match(/Tickets on sale|Open now|From \$25|Buy tickets|Get a pass|(?:All tickets|Tickets) on HåfaPass/g) || []

describe.each(salePages)('a HåfaPass sale on %s', (_, path, body, page, href, at, route) => {
  it.each([['the phone reconnects', async () => { await signal('offline'); await signal('online') }], ['Back brings the page out of storage', reopen], ['someone returns to the tab', away]])('is only a plain link when %s, until the server answers again', async (__, returns) => {
    let answer = (): Answer | Promise<Answer> => ({ body })
    open(path, () => answer(), page, at, route)
    await waitFor(() => expect(claims().length).toBeGreaterThan(0))
    await settle()
    const before = claims()
    let reply: (value: Answer) => void = () => undefined
    answer = () => new Promise((resolve) => { reply = resolve })
    await returns()
    expect(claims()).toEqual([])
    const links = screen.getAllByRole('link', { name: 'View on HåfaPass' })
    expect(links.map((link) => link.getAttribute('href'))).toContain(href)

    await act(async () => { reply({ body }) })
    await waitFor(() => expect(claims()).toEqual(before))
  })
})

const HP = 'https://hafapass.shimizu-technology.com/events/last-year'
const item = (over: object) => ({
  id: '7', title: 'Alumni dinner', shortDescription: null, startsAt: null, endsAt: null, dateLabel: 'June 2090', venueName: null, kind: 'fundraiser', status: 'open',
  ticketState: null, minAllInPriceCents: null, ticketTypes: [], availabilityLabel: null, buyUrl: HP, ctaLabel: null, stale: false, ...over,
})

it('Tickets doesn’t take an address for a listing because it looks like HåfaPass', async () => {
  open(/\/tickets$/, () => ({ body: { ...tickets, passes: [], fundraiserEvents: [item({})] } }), <TicketsPage />)
  expect(await screen.findByRole('link', { name: 'Event details' })).toHaveAttribute('href', '/fundraisers/7')
  expect(document.querySelector(`a[href="${HP}"]`)).toBeNull()
})

it('Tickets keeps a planned event, and its details, when its listing is out of date beside game tickets', async () => {
  open(/\/tickets$/, () => ({ body: { ...tickets, fundraiserEvents: [item({ status: 'planned', stale: true })] } }), <TicketsPage />)
  expect(await screen.findByRole('link', { name: 'Event details' })).toHaveAttribute('href', '/fundraisers/7')
  expect(document.querySelector(`a[href="${HP}"]`)).toBeNull()
})

const openFundraiser = (event: Partial<PublicCampaignEvent>, status = 'active') => open(/\/fundraisers\/20$/, () => ({ body: { event: { ...upcomingEvent, ...event }, campaign: { ...campaign, status }, hafapass } }), <FundraiserDetailPage />, '/fundraisers/20', '/fundraisers/:id')

it.each([
  ['the organizers’ own checkout', { ticketState: 'on_sale', buyUrl: door }],
  ['the organizers’ own checkout, on an out of date list', { stale: true, buyUrl: door }],
  ['nothing', { ticketState: 'on_sale', buyUrl: null }],
])('Tickets never calls it HåfaPass when a matched event comes with %s', async (_, over) => {
  open(/\/tickets$/, () => ({ body: { ...tickets, campaign: { ...campaign, allTicketsUrl: null }, passes: [], fundraiserEvents: [item(over)] } }), <TicketsPage />)
  expect(await screen.findByRole('link', { name: 'Event details' })).toHaveAttribute('href', '/fundraisers/7')
  await settle()
  expect(screen.queryByRole('link', { name: /HåfaPass/ })).toBeNull()
  expect(typedIn()).toBe(0)
})

it('an address on an event nobody linked to HåfaPass closes with the host year, wherever it leads', async () => {
  openFundraiser({ hafapass: null, hafapassEventId: null, externalUrl: HP }, 'archived')
  await screen.findByRole('heading', { name: 'Alumni dinner' })
  await settle()
  expect(document.querySelector(`a[href="${HP}"]`)).toBeNull()
})

it.each([['sales_ended', 'Sales ended'], ['sold_out', 'Sold out']] as const)('shows no price beside a sale that is %s, before the event is over', async (ticketState, label) => {
  const pass: HafapassEventSummary = { ...hafapassEvent, isPass: true, ticketState, endsAt: '2090-07-20T10:00:00Z' }
  open(/\/tickets$/, () => ({ body: { ...tickets, passes: [pass] } }), <TicketsPage />)
  expect(await screen.findByText(label)).toBeInTheDocument()
  await settle()
  expect(document.body.textContent).not.toContain('$25')
})

it('shows no price on an event the organizers marked sold out', async () => {
  openFundraiser({ status: 'sold_out' })
  expect(await screen.findByText('Sold out')).toBeInTheDocument()
  await settle()
  expect(document.body.textContent).not.toContain('$25')
})

describe('golf on the host class page', () => {
  const golfSite = 'https://golf.example.com/'
  const golf = (over: Partial<PublicCampaignEvent>) => open(/\/host-year/, () => ({ body: { ...hostYear, ...sale, campaign: { ...campaign, golfUrl: golfSite }, events: [{ ...upcomingEvent, id: '4', kind: 'golf', title: 'Golf day', ...over }, completedEvent] } }), <HostYearPage />)
  const site = () => document.querySelector(`a[href="${golfSite}"]`)

  it.each([
    ['its listing sold out', { hafapass: { ...hafapassEvent, ticketState: 'sold_out' as const } }],
    ['its listing is on sale', {}],
    ['its listing didn’t come with the answer', { hafapass: null }],
  ])('sold on HåfaPass, never opens the older golf site when %s', async (_, over) => {
    golf(over)
    expect(await screen.findByRole('link', { name: /Golf day/ })).toHaveAttribute('href', '/fundraisers/4')
    await settle()
    expect(site()).toBeNull()
  })

  it.each([['first', [0, 1]], ['last', [1, 0]]])('keeps the site of an open outing that sells for itself, listed %s beside a sold-out one on HåfaPass', async (_, order) => {
    const outings = [{ ...upcomingEvent, id: '4', kind: 'golf' as const, title: 'Own golf', hafapass: null, hafapassEventId: null }, { ...upcomingEvent, id: '5', kind: 'golf' as const, title: 'Listed golf', hafapass: { ...hafapassEvent, ticketState: 'sold_out' as const } }]
    open(/\/host-year/, () => ({ body: { ...hostYear, campaign: { ...campaign, golfUrl: golfSite }, events: order.map((index) => outings[index]) } }), <HostYearPage />)
    await waitFor(() => expect(site()).not.toBeNull())
  })

  it('keeps its own site while golf isn’t on HåfaPass', async () => {
    golf({ hafapass: null, hafapassEventId: null })
    await waitFor(() => expect(site()).not.toBeNull())
  })
})

describe('reading again every two minutes', () => {
  // A quarter of a minute at a time, so each answer can plan the next read.
  const minutes = async (count: number) => { for (let i = 0; i < count * 4; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(15_000) }) }
  const finished = { ...tournament, startDate: '2025-06-20', endDate: '2025-07-18', status: 'completed' }
  const old = { ...game, status: 'final', homeScore: 50, awayScore: 40 }
  const late = { ...game, status: 'postponed', startTime: '2025-06-28T19:00:00+10:00' }
  const start = async (path: RegExp, body: unknown, page: ReactElement, at?: string, route?: string) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const asked = open(path, () => ({ body }), page, at, route)
    await waitFor(() => expect(asked).toHaveBeenCalled())
    await minutes(0.25)
    return asked
  }
  const watched = gamePages.filter(([name]) => !/Home|scoreboard|Tonight/.test(name))
  /** The same page with every ticket address taken out, or after its year. */
  const change = (body: unknown, games: unknown[], season: unknown, link: string) => JSON.parse(JSON.stringify(body), (key, value) => key === 'games' ? games : key === 'tournament' && value ? season : key === 'ticketSourceUrl' ? link : value)
  beforeEach(() => inSeason())

  it.each(watched)('%s does while a ticket is on offer', async (_, path, body, page, at, route) => {
    const asked = await start(path, body, page, at, route)
    await minutes(5)
    expect(asked.mock.calls.length).toBeGreaterThan(2)
  })

  it.each(watched)('%s doesn’t with nothing on offer, and still reads after a reconnect', async (_, path, body, page, at, route) => {
    const asked = await start(path, change(body, [{ ...game, ticketUrl: null }], tournament, '/tickets'), page, at, route)
    await minutes(5)
    expect(asked).toHaveBeenCalledTimes(1)
    await signal('offline')
    await signal('online')
    expect(asked).toHaveBeenCalledTimes(2)
  })

  it.each(watched)('%s doesn’t for a finished year, and sells nothing in it', async (_, path, body, page, at, route) => {
    inSeason(finished as typeof tournament)
    const asked = await start(path, change(body, [old, late], finished, door), page, at, route)
    expect(typedIn()).toBe(0)
    await minutes(5)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('a class page sells nothing for a game left postponed in another year', async () => {
    const [, path, body, page, at, route] = gamePages.find(([name]) => name === 'a class')!
    const asked = await start(path, change(body, [{ ...game, tournamentId: '99', status: 'postponed' }, { ...game, id: '2', ticketUrl: null }], tournament, door), page, at, route)
    expect(screen.getByText('Next games')).toBeInTheDocument()
    expect(typedIn()).toBe(0)
    await minutes(5)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('a game that runs past the planned last day still has its tickets', async () => {
    const season = { ...tournament, startDate: '2025-06-20', endDate: '2025-07-18', status: 'live' }
    await start(/\/schedule$/, { ...schedule, tournament: season }, <SchedulePage />)
    expect(typedIn()).toBe(1)
  })

  it.each(watched)('%s waits while the phone is offline', async (_, path, body, page, at, route) => {
    const asked = await start(path, body, page, at, route)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await signal('offline')
    await minutes(5)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  const closed = { ...campaign, donationUrl: null }
  const golfer = { ...upcomingEvent, kind: 'golf', status: 'planned', hafapass: null, hafapassEventId: null, externalUrl: door }
  const soon = { ...hafapassEvent, ticketState: 'upcoming' }
  const alone = { ...tickets, passes: [], fundraiserEvents: [] as object[] }
  const listed = (over: object) => ({ ...alone, fundraiserEvents: [item({ id: 'hp-7', ticketState: 'on_sale', minAllInPriceCents: 2500, ...over })] })
  const fundraiser = (event: object) => ({ event, campaign: closed, hafapass })
  const detail = [/\/fundraisers\/20$/, <FundraiserDetailPage />, '/fundraisers/20', '/fundraisers/:id'] as const
  const withdrawn: [string, RegExp, ReactElement, string | undefined, string | undefined, unknown, unknown, string | RegExp][] = [
    ['planned golf is called off, on its page', detail[0], detail[1], detail[2], detail[3], fundraiser(golfer), fundraiser({ ...golfer, status: 'cancelled' }), /Golf tournament site/],
    ['the golf site closes, on the host class page', /\/host-year/, <HostYearPage />, undefined, undefined, { ...hostYear, campaign: { ...closed, golfUrl: door }, events: [golfer, { ...golfer, id: '4', status: 'open' }] }, { ...hostYear, campaign: closed, events: [] }, /Golf tournament site/],
    ['the only sale is cancelled, on Tickets', /\/tickets$/, <TicketsPage />, undefined, undefined, listed({}), listed({ status: 'cancelled' }), /Buy tickets/],
    ['the only event sold on HåfaPass is cancelled, on Tickets', /\/tickets$/, <TicketsPage />, undefined, undefined, { ...alone, fundraiserEvents: [item({ ticketState: 'on_sale' })] }, { ...alone, fundraiserEvents: [item({ ticketState: 'on_sale', status: 'cancelled' })] }, /Alumni dinner/],
    ['a price changes before sales open, on Tickets', /\/tickets$/, <TicketsPage />, undefined, undefined, { ...tickets, passes: [soon] }, { ...tickets, passes: [{ ...soon, minAllInPriceCents: 4000 }] }, /From \$25(?!,)/],
    ['a price changes before sales open, on a fundraiser', detail[0], detail[1], detail[2], detail[3], fundraiser({ ...upcomingEvent, hafapass: soon }), fundraiser({ ...upcomingEvent, hafapass: { ...soon, minAllInPriceCents: 4000 } }), /From \$25(?!,)/],
    ['a price changes before sales open, on the host class page', /\/host-year/, <HostYearPage />, undefined, undefined, { ...hostYear, campaign: closed, events: [], hafapass: { ...hafapass, events: [soon] } }, { ...hostYear, campaign: closed, events: [], hafapass: { ...hafapass, events: [{ ...soon, minAllInPriceCents: 4000 }] } }, /From \$25(?!,)/],
    ['a postponed game’s tickets are taken down', /\/schedule$/, <SchedulePage />, undefined, undefined, { ...schedule, games: [{ ...game, status: 'postponed', startTime: '2026-01-02T19:00:00+10:00' }] }, { ...schedule, games: [{ ...game, status: 'postponed', startTime: '2026-01-02T19:00:00+10:00', ticketUrl: null }] }, /Tickets/],
  ]
  it.each(withdrawn)('notices when %s', async (_, path, page, at, route, before, after, gone) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let body = before
    open(path, () => ({ body }), page, at, route)
    const shown = () => gone.toString().includes('Tickets') ? typedIn() > 0 : (gone as RegExp).test(document.querySelector('main, body')!.textContent || '')
    await waitFor(() => expect(shown()).toBe(true))
    await minutes(0.25)
    body = after
    await minutes(2.25)
    expect(shown()).toBe(false)
    if (gone.toString().includes('25')) expect(screen.getByText('From $40')).toBeInTheDocument()
  })

  it.each<[string, RegExp, unknown, ReactElement, string?, string?]>([
    ['a fundraiser', detail[0], fundraiser(golfer), detail[1], detail[2], detail[3]],
    ['a host class page with nothing but its golf site', /\/host-year/, { ...hostYear, campaign: { ...closed, golfUrl: door }, events: [] }, <HostYearPage />],
  ])('goes on asking after a failed read, so an organizers’ link leaves and comes back by itself, on %s', async (_, path, body, page, at, route) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let lost = false
    open(path, () => { if (lost) throw new Error('Gym signal lost'); return { body } }, page, at, route)
    await waitFor(() => expect(typedIn()).toBe(1))
    lost = true
    await minutes(2.25)
    expect(typedIn()).toBe(0)
    lost = false
    await minutes(2.25)
    expect(typedIn()).toBe(1)
  })

  it.each<[string, RegExp, unknown, ReactElement, string?, string?]>([
    ['the host class page', /\/host-year/, { ...hostYear, campaign: closed, events: [completedEvent] }, <HostYearPage />],
    ['a fundraiser', /\/fundraisers\/20$/, { event: { ...upcomingEvent, hafapass: { ...hafapassEvent, ticketState: 'sold_out' } }, campaign: closed, hafapass }, <FundraiserDetailPage />, '/fundraisers/20', '/fundraisers/:id'],
    ['Tickets', /\/tickets$/, { ...tickets, passes: [{ ...hafapassEvent, ticketState: 'sold_out' }] }, <TicketsPage />],
    ['Tickets, past the end of a sale still marked on sale,', /\/tickets$/, { ...tickets, passes: [{ ...hafapassEvent, startsAt: '2026-01-01T09:00:00Z', endsAt: '2026-01-02T09:00:00Z' }] }, <TicketsPage />],
    ['Tickets, for an event the host class marked sold out,', /\/tickets$/, { ...alone, fundraiserEvents: [item({ status: 'sold_out', ticketState: 'on_sale' })] }, <TicketsPage />],
  ])('%s doesn’t with nothing on sale', async (_, path, body, page, at, route) => {
    const asked = await start(path, body, page, at, route)
    await minutes(5)
    expect(asked).toHaveBeenCalledTimes(1)
  })
})

it('a finished year keeps its scores when the phone comes back to no signal', async () => {
  let gone = false
  open(/\/schedule$/, () => { if (gone) throw new Error('Gym signal lost'); return { body: { ...schedule, games: [{ ...game, status: 'final', homeScore: 51, awayScore: 47 }] } } }, <HistoryDetailPage />, '/history/2090', '/history/:year')
  expect(await screen.findByText('51')).toBeInTheDocument()
  await settle()
  gone = true
  await signal('offline')
  await signal('online')
  expect(screen.getByText('51')).toBeInTheDocument()
})

describe('the table on a year in play', () => {
  const season = { ...tournament, startDate: '2020-07-01', status: 'live' }
  const result = (id: string, done: boolean) => ({ ...game, id, startTime: '2026-07-03T19:00:00+10:00', status: done ? 'final' : 'live', homeScore: 50, awayScore: 40 })
  /** `counted` is what the table says, `finals` what the games say. */
  const now = { finals: 1, counted: 1, table: 'fresh' as 'fresh' | 'saved' | 'lost', others: [] as object[] }
  beforeEach(async () => {
    Object.assign(now, { finals: 1, counted: 1, table: 'fresh', others: [] })
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const standings = /standings/.test(input)
      if (standings && now.table === 'lost') throw new Error('Gym signal lost')
      const body = /schedule/.test(input) ? { ...schedule, tournament: season, games: [result('1', now.finals > 0), result('2', now.finals > 1), ...now.others] }
        : standings ? { tournament: season, divisions: ['Maroon'], scoreCoverage: { scoredGames: now.counted, totalGames: 2, percent: 50, scoredPoolGames: now.counted, totalPoolGames: 2 }, standings: [{ id: 's', team: game.homeTeam, division: 'Maroon', wins: now.counted, losses: 0, pointDifferential: 10, rank: 1 }] }
        : /champions/.test(input) ? { championRecords: [] } : {}
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', ...(standings && now.table === 'saved' ? { 'X-FD-Saved-Copy': '1' } : {}) } })
    }))
    render(<MemoryRouter initialEntries={['/history/2090']}><Routes><Route path="/history/:year" element={<HistoryDetailPage />} /></Routes></MemoryRouter>)
    expect(await screen.findByText('1 of 2 pool games are final.')).toBeInTheDocument()
  })
  const reconnect = async () => { await signal('offline'); await signal('online') }

  it('keeps up with its games', async () => {
    Object.assign(now, { finals: 2, counted: 2 })
    await reconnect()
    await waitFor(() => expect(screen.queryByText('1 of 2 pool games are final.')).toBeNull())
    expect(screen.getByRole('heading', { name: 'Pool standings' })).toBeInTheDocument()
  })

  it.each([
    ['didn’t load', { finals: 2, counted: 2, table: 'lost' as const }],
    ['is a saved copy', { finals: 2, counted: 1, table: 'saved' as const }],
    ['was counted before the last game ended', { finals: 2, counted: 1 }],
    ['was counted before the last game ended, with another game cancelled,', { finals: 2, counted: 1, others: [{ ...result('3', false), status: 'cancelled' }] }],
  ])('leaves when it %s beside newer games, and Try again brings it back', async (_, change) => {
    Object.assign(now, change)
    await reconnect()
    expect(await screen.findByText(/Some of this page didn’t load: standings\./)).toBeInTheDocument()
    expect(document.querySelectorAll('.game-state--final')).toHaveLength(2)
    expect(screen.queryByRole('heading', { name: 'Pool standings' })).toBeNull()
    expect(screen.queryByText('1 of 2 pool games are final.')).toBeNull()

    Object.assign(now, { counted: 2, table: 'fresh' })
    await act(async () => { screen.getByRole('button', { name: 'Try again' }).click() })
    expect(await screen.findByRole('heading', { name: 'Pool standings' })).toBeInTheDocument()
    expect(screen.queryByText(/didn’t load/)).toBeNull()
  })
})

it('Info holds the place of its ticket link while it asks', async () => {
  inSeason()
  const [, path, body, page] = gamePages.find(([name]) => name === 'Info')!
  let answer = (): Answer | Promise<Answer> => ({ body })
  open(path, () => answer(), page)
  await waitFor(() => expect(typedIn()).toBe(1))
  await settle()
  answer = () => new Promise(() => undefined)
  await signal('offline')
  await signal('online')
  expect(document.querySelector('.is-blank')).toHaveTextContent('Old checkout')
  expect(screen.queryByRole('link', { name: 'Tournament tickets' })).toBeNull()
})
