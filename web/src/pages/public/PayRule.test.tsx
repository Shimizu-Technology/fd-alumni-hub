import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { offlineSiteMode } from '../../lib/siteMode'
import type { Game, HafapassEventSummary, PublicCampaignEvent } from '../../lib/types'
import { campaign, completedEvent, hafapass, hafapassEvent, hostYear, tournament, upcomingEvent } from '../../test/fundraiserFixtures'
import { inSeason } from '../../test/season'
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

beforeEach(() => {
  window.localStorage.clear()
  inSeason()
})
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
  tournament, campaign: { ...campaign, tournamentId: '1', allTicketsUrl: goto }, hafapass, passes: [{ ...hafapassEvent, isPass: true }], gameNights: [], otherEvents: [], fundraiserEvents: [],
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
const typedIn = () => document.querySelectorAll(`a[href^="${door}"]`).length

describe.each(gamePages)('a ticket address typed in by organizers, on %s', (name, path, body, page, at, route) => {
  const loaded = () => name === 'Info' ? screen.findByText('East door') : waitFor(() => expect(document.querySelector('.game-side')).not.toBeNull())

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
/** Everything a page can only say while it is sure. */
const claims = () => (document.body.textContent || '').match(/Tickets on sale|Open now|From \$25|Buy tickets|Get a pass|(?:All tickets|Tickets) on HåfaPass/g) || []

describe.each(salePages)('a HåfaPass sale on %s', (_, path, body, page, href, at, route) => {
  const linked = () => [...document.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')).includes(href)

  it.each([['the phone reconnects', async () => { await signal('offline'); await signal('online') }], ['Back brings the page out of storage', reopen], ['someone returns to the tab', away]])('says it is checking when %s, and claims nothing until the server answers again', async (__, returns) => {
    let answer = (): Answer | Promise<Answer> => ({ body })
    open(path, () => answer(), page, at, route)
    await waitFor(() => expect(linked()).toBe(true))
    await settle()
    const before = claims()
    expect(before.length).toBeGreaterThan(0)
    let reply: (value: Answer) => void = () => undefined
    answer = () => new Promise((resolve) => { reply = resolve })
    await returns()
    expect(claims()).toEqual([])
    expect(linked()).toBe(false)
    expect(screen.getAllByText('Checking tickets').length).toBeGreaterThan(0)

    await act(async () => { reply({ body }) })
    await waitFor(() => expect(claims()).toEqual(before))
    expect(linked()).toBe(true)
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

  const signUp = `${golfSite}fd/register`
  it.each<[string, Partial<PublicCampaignEvent>, string]>([
    ['open, with no address of its own', { status: 'open', externalUrl: null }, signUp],
    ['only planned, beside nothing open', { status: 'planned', externalUrl: null }, ''],
    ['sold out', { status: 'sold_out', externalUrl: null }, ''],
  ])('leads to the whole golf address only for an outing that is open: %s', async (_, over, href) => {
    open(/\/host-year/, () => ({ body: { ...hostYear, campaign: { ...campaign, golfUrl: signUp }, events: [{ ...upcomingEvent, id: '4', kind: 'golf', title: 'Golf day', hafapass: null, hafapassEventId: null, ...over }] } }), <HostYearPage />)
    await screen.findByRole('link', { name: /Golf day/ })
    await settle()
    expect(screen.queryByRole('link', { name: 'Golf tournament site' })?.getAttribute('href') || '').toBe(href)
  })

  it('links the site’s home page, not a registration page, while no outing is listed', async () => {
    open(/\/host-year/, () => ({ body: { ...hostYear, campaign: { ...campaign, golfUrl: `${golfSite}register?day=1` }, events: [completedEvent] } }), <HostYearPage />)
    await waitFor(() => expect(site()).toHaveTextContent('Golf tournament site'))
    expect(document.querySelector('a[href*="register"]')).toBeNull()
  })
})

describe('a golf fundraiser that sells its own places', () => {
  const show = async (event: Partial<PublicCampaignEvent>, golfUrl: string | null) => {
    open(/\/fundraisers\/20$/, () => ({ body: { event: { ...upcomingEvent, kind: 'golf', hafapass: null, hafapassEventId: null, externalUrl: `${door}register`, ...event }, campaign: { ...campaign, golfUrl }, hafapass } }), <FundraiserDetailPage />, '/fundraisers/20', '/fundraisers/:id')
    await screen.findByRole('heading', { name: 'Alumni dinner' })
    await settle()
  }
  const out = () => [...document.querySelectorAll('.event-detail a[href]')].map((link) => [link.textContent?.trim(), link.getAttribute('href')])

  it.each<[string, Partial<PublicCampaignEvent>, string | null, string[][]]>([
    ['planned', { status: 'planned' }, 'https://golf.example.com/register?day=1', [['Golf tournament site', 'https://golf.example.com/']]],
    ['planned, with its own button text', { status: 'planned', ctaLabel: 'Register now' }, 'https://golf.example.com', [['Golf tournament site', 'https://golf.example.com/']]],
    ['planned, and nobody gave the golf site', { status: 'planned' }, null, []],
    ['open', { status: 'open' }, 'https://golf.example.com', [['Register for golf', `${door}register`]]],
    ['sold out', { status: 'sold_out' }, 'https://golf.example.com', []],
    ['open, past its end', { status: 'open', startsAt: '2025-05-01T08:00:00+10:00', endsAt: '2025-05-01T17:00:00+10:00' }, 'https://golf.example.com', []],
  ])('links its registration only while that is open: %s', async (_, event, golfUrl, links) => {
    await show(event, golfUrl)
    expect(out()).toEqual(links)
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

  it.each([['postponed', 'postponed'], ['still marked live', 'live']])('a game %s and moved past the planned last day still has its tickets', async (_, status) => {
    const season = { ...tournament, startDate: '2025-06-20', endDate: '2025-07-18', status: 'live' }
    await start(/\/schedule$/, { ...schedule, tournament: season, games: [{ ...game, status }] }, <SchedulePage />)
    expect(typedIn()).toBe(1)
  })

  it.each([['live', 23, 1], ['live', 25, 0], ['delayed', 23, 1], ['delayed', 25, 0], ['postponed', 1, 0], ['scheduled', 1, 1], ['scheduled', 4, 0]])('a game still marked %s, %i hours after its start, has %i ticket links', async (status, hours, links) => {
    await start(/\/schedule$/, { ...schedule, games: [{ ...game, status, startTime: new Date(Date.now() - hours * 3_600_000).toISOString() }] }, <SchedulePage />)
    expect(typedIn()).toBe(links)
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
  const fundraiser = (event: object) => ({ event, campaign: { ...closed, golfUrl: door }, hafapass })
  const detail = [/\/fundraisers\/20$/, <FundraiserDetailPage />, '/fundraisers/20', '/fundraisers/:id'] as const
  const withdrawn: [string, RegExp, ReactElement, string | undefined, string | undefined, unknown, unknown, string | RegExp][] = [
    ['planned golf is called off, on its page', detail[0], detail[1], detail[2], detail[3], fundraiser(golfer), fundraiser({ ...golfer, status: 'cancelled' }), /Golf tournament site/],
    ['the golf site closes, on the host class page', /\/host-year/, <HostYearPage />, undefined, undefined, { ...hostYear, campaign: { ...closed, golfUrl: door }, events: [golfer, { ...golfer, id: '4', status: 'open' }] }, { ...hostYear, campaign: closed, events: [] }, /Golf tournament site/],
    ['the only sale is cancelled, on Tickets', /\/tickets$/, <TicketsPage />, undefined, undefined, listed({}), listed({ status: 'cancelled' }), /Buy tickets/],
    ['the only event sold on HåfaPass is cancelled, on Tickets', /\/tickets$/, <TicketsPage />, undefined, undefined, { ...alone, fundraiserEvents: [item({ ticketState: 'on_sale' })] }, { ...alone, fundraiserEvents: [item({ ticketState: 'on_sale', status: 'cancelled' })] }, /Alumni dinner/],
    ['a price changes before sales open, on Tickets', /\/tickets$/, <TicketsPage />, undefined, undefined, { ...tickets, passes: [soon] }, { ...tickets, passes: [{ ...soon, minAllInPriceCents: 4000 }] }, /From \$25(?!,)/],
    ['a price changes before sales open, on a fundraiser', detail[0], detail[1], detail[2], detail[3], fundraiser({ ...upcomingEvent, hafapass: soon }), fundraiser({ ...upcomingEvent, hafapass: { ...soon, minAllInPriceCents: 4000 } }), /From \$25(?!,)/],
    ['a price changes before sales open, on the host class page', /\/host-year/, <HostYearPage />, undefined, undefined, { ...hostYear, campaign: closed, events: [], hafapass: { ...hafapass, events: [soon] } }, { ...hostYear, campaign: closed, events: [], hafapass: { ...hafapass, events: [{ ...soon, minAllInPriceCents: 4000 }] } }, /From \$25(?!,)/],
    ['a postponed game’s tickets are taken down', /\/schedule$/, <SchedulePage />, undefined, undefined, { ...schedule, games: [{ ...game, status: 'postponed' }] }, { ...schedule, games: [{ ...game, status: 'postponed', ticketUrl: null }] }, /Tickets/],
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

describe('the pool table on a year’s page', () => {
  const live = { ...tournament, startDate: '2020-07-01', status: 'live' }
  const inDivision = (id: string, name: string, divisionId = 'maroon') => ({ ...team(id, name), divisionId })
  const [a, b, c] = [inDivision('a', 'Class 2010'), inDivision('b', 'Class 2011'), inDivision('c', 'Class 2012')]
  const legends = (id: string) => ({ ...inDivision(id, `Class 198${id}`, 'legends'), division: 'Legends' })
  const pool = (id: string, homeTeam: typeof a, awayTeam: typeof a, over: object = {}) => ({
    ...game, id, homeTeam, awayTeam, homeTeamId: homeTeam.id, awayTeamId: awayTeam.id, divisionId: homeTeam.divisionId, division: homeTeam.division, ticketUrl: null, startTime: '2026-07-03T19:00:00+10:00', status: 'final', homeScore: 50, awayScore: 40, ...over,
  })
  const row = (of: typeof a, wins: number, losses: number, pointDifferential: number) => ({ id: `row-${of.id}`, teamId: of.id, team: of, division: 'Maroon', wins, losses, pointDifferential, rank: 1 })
  const first = pool('1', a, b)
  const second = pool('2', a, c)
  const unplayed = { status: 'scheduled', homeScore: null, awayScore: null, startTime: '2090-07-03T19:00:00+10:00' }
  const afterOne = [row(a, 1, 0, 10), row(b, 0, 1, -10), row(c, 0, 0, 0)]
  const afterTwo = [row(a, 2, 0, 20), row(b, 0, 1, -10), row(c, 0, 1, -10)]

  type Now = { games: object[]; rows: object[]; table: 'fresh' | 'saved' | 'lost'; season: object }
  const now = {} as Now
  const show = async (state: Partial<Now>) => {
    Object.assign(now, { table: 'fresh', season: live, ...state })
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const standings = /standings/.test(input)
      if (standings && now.table === 'lost') throw new Error('Gym signal lost')
      const scoreCoverage = { scoredGames: 1, totalGames: 2, percent: 50, scoredPoolGames: 1, totalPoolGames: 2 }
      const body = /schedule/.test(input) ? { ...schedule, tournament: now.season, games: now.games }
        : standings ? { tournament: now.season, divisions: ['Maroon'], scoreCoverage, standings: now.rows, divisionStandings: [{ division: { id: 'maroon', name: 'Maroon', slug: 'maroon', position: 1 }, scoreCoverage, standings: now.rows }] }
        : /champions/.test(input) ? { championRecords: [] } : {}
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', ...(standings && now.table === 'saved' ? { 'X-FD-Saved-Copy': '1' } : {}) } })
    }))
    render(<MemoryRouter initialEntries={['/history/2090']}><Routes><Route path="/history/:year" element={<HistoryDetailPage />} /></Routes></MemoryRouter>)
    await waitFor(() => expect(document.querySelector('.game-side')).not.toBeNull())
    await settle()
  }
  const table = () => screen.queryByRole('heading', { name: 'Pool standings' })
  const failed = () => screen.queryByText(/Some of this page didn’t load: standings\./)
  const reconnect = async () => { await signal('offline'); await signal('online') }

  it('shows beside the finals it was made from, and keeps up with them', async () => {
    await show({ games: [first, { ...second, ...unplayed }], rows: afterOne })
    expect(table()).toBeInTheDocument()
    expect(screen.getByText('1 of 2 pool games are final.')).toBeInTheDocument()
    Object.assign(now, { games: [first, second], rows: afterTwo })
    await reconnect()
    expect(await screen.findByText('2 of 2 pool games are final.')).toBeInTheDocument()
    expect(table()).toBeInTheDocument()
  })

  it.each<[string, Partial<Now>]>([
    ['didn’t load', { rows: afterTwo, table: 'lost' }],
    ['is a saved copy', { rows: afterTwo, table: 'saved' }],
    ['was counted before the last game ended', { rows: afterOne }],
    ['was counted before the last game ended, beside a cancelled game', { rows: afterOne, games: [first, second, pool('3', b, c, { status: 'cancelled', homeScore: null, awayScore: null })] }],
    ['was counted before the last game ended, beside a division without standings', { rows: afterOne, games: [first, second, pool('3', legends('4'), legends('5'), unplayed)] }],
    ['was made before a winner was corrected', { rows: [row(a, 1, 1, 0), row(b, 1, 0, 10), row(c, 0, 1, -10)] }],
    ['has the right wins from an older score', { rows: [row(a, 2, 0, 25), row(b, 0, 1, -15), row(c, 0, 1, -10)] }],
    ['has no row for a team that played', { rows: afterTwo.slice(0, 2) }],
    ['counts a win nobody here can see', { rows: [...afterTwo, row(inDivision('d', 'Class 2013'), 1, 0, 5)] }],
  ])('is hidden when it %s, and Try again brings it back', async (_, change) => {
    await show({ games: [first, second], ...change })
    expect(failed()).toBeInTheDocument()
    expect(table()).toBeNull()
    expect(screen.queryByText(/pool games are final/)).toBeNull()
    Object.assign(now, { rows: afterTwo, table: 'fresh' })
    await act(async () => { screen.getByRole('button', { name: 'Try again' }).click() })
    await waitFor(() => expect(table()).toBeInTheDocument())
    expect(failed()).toBeNull()
  })

  it.each<[string, object]>([
    ['cancelled', pool('3', b, c, { status: 'cancelled', homeScore: null, awayScore: null })],
    ['in a division without standings, unplayed', pool('3', legends('4'), legends('5'), unplayed)],
    ['in a division without standings, played', pool('3', legends('4'), legends('5'))],
    ['between unnamed teams', pool('3', a, b, { ...unplayed, placeholder: true })],
    ['marked with a division neither team is in', pool('3', a, b, { divisionId: 'gold' })],
  ])('isn’t hidden by a game that can’t count: %s', async (_, other) => {
    const past = { ...tournament, startDate: '2025-06-20', endDate: '2025-07-18', status: 'completed' }
    await show({ games: [first, second, other], rows: afterTwo, season: past })
    expect(table()).toBeInTheDocument()
    expect(failed()).toBeNull()
  })

  it('stays away quietly from a finished year with scores missing', async () => {
    const past = { ...tournament, startDate: '2025-06-20', endDate: '2025-07-18', status: 'completed' }
    await show({ games: [first, { ...second, homeScore: null, awayScore: null }], rows: afterOne, season: past })
    expect(table()).toBeNull()
    expect(failed()).toBeNull()
  })
})

it('Info holds the place of its ticket link while it asks', async () => {
  const [, path, body, page] = gamePages.find(([name]) => name === 'Info')!
  let answer = (): Answer | Promise<Answer> => ({ body })
  open(path, () => answer(), page)
  await waitFor(() => expect(typedIn()).toBe(1))
  await settle()
  answer = () => new Promise(() => undefined)
  await signal('offline')
  await signal('online')
  expect(document.querySelector('.is-checking')).toHaveTextContent('Checking tickets')
  expect(screen.queryByRole('link', { name: 'Tournament tickets' })).toBeNull()
})

describe('Tickets: whose list it is', () => {
  // The API gives the list the site's tournament, and the campaign its own.
  const listing = item({ id: 'hp-7', status: 'open', ticketState: 'on_sale', buyUrl: HP, minAllInPriceCents: 2500 })
  const list = (season: typeof tournament, tournamentId?: string | null) => ({ ...tickets, tournament: season, campaign: { ...tickets.campaign, tournamentId }, fundraiserEvents: [listing] }) as never
  const out = () => [HP, goto, hafapassEvent.buyUrl].filter((href) => document.querySelector(`a[href="${href}"]`))
  const next = { ...tournament, id: '2', year: 2091, startDate: '2091-07-01', endDate: '2091-07-20' }

  it.each<[string, string | null | undefined, number]>([
    ['this tournament’s', '1', 3],
    ['another’s', '2', 0],
    ['nobody’s, from an API that doesn’t say', undefined, 0],
  ])('shows every row as soon as /tickets answers, and sells only its own: %s', async (_, tournamentId, links) => {
    vi.spyOn(api, 'publicTickets').mockResolvedValue(list(tournament, tournamentId))
    const second = vi.spyOn(api, 'publicHostYear').mockImplementation(() => new Promise(() => undefined))
    render(<MemoryRouter><TicketsPage /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Passes' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2)
    expect(second).not.toHaveBeenCalled()
    expect(out()).toHaveLength(links)
    if (!links) expect(claims()).toEqual([])
    expect(screen.queryByText(/didn’t load|couldn’t refresh/)).toBeNull()
  })

  it('goes on reading when the site moves to another tournament, through a failed read, and then sells that one', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const asked = vi.spyOn(api, 'publicTickets').mockResolvedValue(list(tournament, '1'))
    const page = () => <MemoryRouter><TicketsPage /></MemoryRouter>
    const { rerender } = render(page())
    await waitFor(() => expect(out()).toHaveLength(3))
    inSeason(next)
    rerender(page())
    await settle()
    expect(out()).toEqual([])
    expect(claims()).toEqual([])
    expect(screen.getByRole('heading', { name: 'Passes' })).toBeInTheDocument()

    asked.mockRejectedValue(new Error('Gym signal lost'))
    for (let step = 0; step < 8; step += 1) await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(asked.mock.calls.length).toBeGreaterThan(1)
    expect(screen.getByRole('heading', { name: 'Passes' })).toBeInTheDocument()
    asked.mockResolvedValue(list(next, '2'))
    for (let step = 0; step < 8; step += 1) await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(out()).toHaveLength(3)
  })
})

it('the host class page goes on reading at its usual pace when the site moves on to another tournament', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const asked = vi.spyOn(api, 'publicHostYear').mockResolvedValue(hostYear)
  const page = () => <MemoryRouter><HostYearPage /></MemoryRouter>
  const { rerender } = render(page())
  await screen.findAllByText('$4,200')
  await settle()
  inSeason({ ...tournament, id: '2' })
  rerender(page())
  await settle()
  expect(document.querySelector('a[href="https://example.com/donate"]')).toBeNull()
  for (let step = 0; step < 14; step += 1) await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
  expect(asked).toHaveBeenCalledTimes(3)
})

it('a host class page with nothing but its golf address goes on reading when the site moves on, through a failed read', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const only = (season: typeof tournament, golfUrl: string) => ({ ...hostYear, campaign: { ...campaign, tournament: season, donationUrl: null, golfUrl }, events: [], posts: [] })
  const other = { ...tournament, id: '2' }
  const asked = vi.spyOn(api, 'publicHostYear').mockResolvedValue(only(tournament, 'https://golf-a.example.com/'))
  const page = () => <MemoryRouter><HostYearPage /></MemoryRouter>
  const { rerender } = render(page())
  const site = () => screen.queryByRole('link', { name: 'Golf tournament site' })?.getAttribute('href')
  await waitFor(() => expect(site()).toBe('https://golf-a.example.com/'))
  await settle()
  asked.mockRejectedValueOnce(new Error('Gym signal lost')).mockResolvedValue(only(other, 'https://golf-b.example.com/'))
  inSeason(other)
  rerender(page())
  await settle()
  expect(site()).toBeUndefined()
  const minutes = async (count: number) => { for (let step = 0; step < count * 4; step += 1) await act(async () => { await vi.advanceTimersByTimeAsync(15_000) }) }
  await minutes(1.75)
  expect(asked).toHaveBeenCalledTimes(2)
  expect(site()).toBeUndefined()
  await minutes(1.75)
  expect(site()).toBe('https://golf-b.example.com/')
})

describe('Home, when the layout hears about another tournament first', () => {
  const other = { ...tournament, id: '2' }
  const pay = () => document.querySelectorAll('a[href^="https://example.com/"]').length
  const page = () => <MemoryRouter><HomePage /></MemoryRouter>
  const start = async () => {
    inSeason(tournament, { siteModeAt: 1 })
    const asked = vi.spyOn(api, 'publicHome').mockResolvedValue(homeWith('fundraising', {}) as never)
    const { rerender } = render(page())
    await waitFor(() => expect(pay()).toBeGreaterThan(0))
    await settle()
    return { asked, redraw: async () => { rerender(page()); await settle() } }
  }

  it('drops every link at once and reads again, once', async () => {
    const { asked, redraw } = await start()
    let answer: (value: unknown) => void = () => undefined
    asked.mockImplementation((() => new Promise((resolve) => { answer = resolve })) as never)
    inSeason(other, { siteModeAt: Date.now() + 1000 })
    await redraw()
    expect(pay()).toBe(0)
    expect(claims()).toEqual([])
    await redraw()
    await redraw()
    expect(asked).toHaveBeenCalledTimes(2)

    // Its own answer now names the new tournament, and what that one sells is back.
    inSeason(other, { siteModeAt: Date.now() })
    const body = homeWith('fundraising', { hostYear: { ...hostYear, campaign: { ...campaign, tournament: other } } })
    await act(async () => { answer({ ...body, siteMode: { ...body.siteMode, tournament: other } }) })
    expect(pay()).toBeGreaterThan(0)
    expect(asked).toHaveBeenCalledTimes(2)
  })

  it('shows no link of the new tournament either, until its own answer lands', async () => {
    // Home still says A, and already holds B's host class.
    const body = homeWith('fundraising', { hostYear: { ...hostYear, campaign: { ...campaign, tournament: other } } })
    inSeason(tournament, { siteModeAt: 1 })
    const asked = vi.spyOn(api, 'publicHome').mockResolvedValue(body as never)
    const { rerender } = render(page())
    await screen.findAllByText('$4,200')
    await settle()
    expect(pay()).toBe(0)

    let answer: (value: unknown) => void = () => undefined
    asked.mockImplementation((() => new Promise((resolve) => { answer = resolve })) as never)
    inSeason(other, { siteModeAt: Date.now() + 1000 })
    // The first draw is the one that could show it, before the read has even begun.
    const seen: number[] = []
    const watch = new MutationObserver(() => seen.push(pay()))
    watch.observe(document.body, { subtree: true, childList: true, attributes: true })
    rerender(page())
    seen.push(pay())
    await settle()
    watch.disconnect()
    expect(Math.max(...seen)).toBe(0)
    expect(claims()).toEqual([])

    inSeason(other, { siteModeAt: Date.now() })
    await act(async () => { answer({ ...body, siteMode: { ...body.siteMode, tournament: other } }) })
    expect(pay()).toBeGreaterThan(0)
    expect(asked).toHaveBeenCalledTimes(2)
  })

  it('keeps its own answer when that is the newer one', async () => {
    const { asked, redraw } = await start()
    inSeason(other, { siteModeAt: Date.now() - 60_000 })
    await redraw()
    expect(pay()).toBeGreaterThan(0)
    expect(asked).toHaveBeenCalledTimes(1)
  })
})

describe('which tournament the site is on is an answer that ages too', () => {
  const show = async () => {
    open(/\/host-year/, () => ({ body: hostYear }), <HostYearPage />)
    await screen.findAllByText('$4,200')
    await settle()
  }

  it('has a link while both answers are fresh', async () => {
    await show()
    expect(document.querySelectorAll('a[href="https://example.com/donate"]').length).toBeGreaterThan(0)
  })

  it.each([
    ['is more than two minutes old', { siteModeAt: Date.now() - 121_000 }, true],
    ['couldn’t be refreshed', { siteModeStale: true }, false],
    ['never came', { siteModeResolved: false, siteModeAt: 0 }, false],
  ])('has none when that answer %s, and doesn’t say giving is closed', async (_, over, checking) => {
    inSeason(tournament, over)
    await show()
    expect(document.querySelector('a[href="https://example.com/donate"]')).toBeNull()
    expect(document.querySelector('a[aria-disabled="true"]') !== null).toBe(checking)
    expect(screen.queryByText(/isn’t open right now/)).toBeNull()
  })
})

/**
 * The rule itself, on every page that can show one of these links: an open offer
 * of the tournament now selling, and an answer less than two minutes old. Any
 * other pairing has no link at all.
 */
describe('every page, every state, every age', () => {
  const past = { ...tournament, id: '99', year: 2025, startDate: '2025-06-20', endDate: '2025-07-18', status: 'completed' as const }
  const give = 'https://example.com/donate'
  const golf = 'https://golf.example.com/'
  const paying = () => [...document.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')!).filter((href) => [door, goto, give, golf, listing].some((address) => href.startsWith(address)))

  // Open in every way, but not the tournament the site is on. Reached by a year, a host class or an event's own address.
  const next = { ...tournament, id: '2', year: 2091, startDate: '2091-07-01', endDate: '2091-07-20' }

  type State = 'open' | 'closed' | 'cancelled' | 'postponed' | 'last year' | 'next year'
  type Page = { name: string; path: RegExp; page: ReactElement; at?: string; route?: string; body: Record<State, unknown> }

  const gameStates: Record<State, [object, object?]> = {
    open: [{}],
    closed: [{ status: 'final', homeScore: 50, awayScore: 40 }],
    cancelled: [{ status: 'cancelled' }],
    postponed: [{ status: 'postponed', startTime: '2026-01-02T19:00:00+10:00' }],
    // Left "delayed" with a score, which is what kept a link among the scores on record.
    'last year': [{ tournamentId: '99', status: 'delayed', homeScore: 50, awayScore: 40, startTime: '2025-07-03T19:00:00+10:00' }, past],
    'next year': [{ tournamentId: '2', startTime: '2091-07-03T19:00:00+10:00' }, next],
  }
  const eachState = (make: (state: State) => unknown) => Object.fromEntries((Object.keys(gameStates) as State[]).map((state) => [state, make(state)])) as Record<State, unknown>
  const withGame = (body: unknown, [change, season]: [object, object?]) => JSON.parse(JSON.stringify(body), (key, value) => (
    value?.homeTeamId ? { ...value, ...change } : key === 'tournament' && season && value ? season : value
  ))
  const infoStates: Record<State, object> = {
    open: tournament, closed: { ...tournament, startDate: '2025-06-20', endDate: '2025-07-18' }, cancelled: { ...tournament, status: 'cancelled' },
    postponed: { ...tournament, status: 'cancelled', startDate: '2091-07-01', endDate: '2091-07-20' }, 'last year': past, 'next year': next,
  }

  const listed = { ...hafapassEvent, isPass: true }
  const own = { ...upcomingEvent, hafapass: null, hafapassEventId: null, externalUrl: door }
  type Sale = { campaign: typeof campaign; listing: object; event: Partial<PublicCampaignEvent>; golf: Partial<PublicCampaignEvent> }
  const sales: Record<State, Sale> = {
    open: { campaign: { ...campaign, golfUrl: golf }, listing: {}, event: {}, golf: {} },
    closed: { campaign: { ...campaign, golfUrl: golf, status: 'archived' }, listing: { ticketState: 'sales_ended' }, event: { status: 'sold_out' }, golf: { status: 'completed' } },
    cancelled: { campaign: { ...campaign, golfUrl: null, donationUrl: null }, listing: { ticketState: 'cancelled' }, event: { status: 'cancelled' }, golf: { status: 'cancelled' } },
    postponed: { campaign: { ...campaign, golfUrl: null, donationUrl: null }, listing: { ticketState: 'upcoming' }, event: { status: 'planned' }, golf: { startsAt: null, dateLabel: 'June 2025' } },
    'last year': { campaign: { ...campaign, golfUrl: golf, tournament: past }, listing: {}, event: {}, golf: {} },
    'next year': { campaign: { ...campaign, golfUrl: golf, tournament: next }, listing: {}, event: {}, golf: {} },
  }
  const sold = (make: (sale: Sale) => unknown) => eachState((state) => make(sales[state]))
  const onHafapass = ({ event, listing }: Sale) => ({ ...upcomingEvent, ...event, hafapass: { ...hafapassEvent, ...listing } })
  const detail = { path: /\/fundraisers\/20$/, page: <FundraiserDetailPage />, at: '/fundraisers/20', route: '/fundraisers/:id' }

  const pages: Page[] = [
    ...gamePages.map(([name, path, body, page, at, route]): Page => ({ name, path, page, at, route, body: name === 'Info' ? eachState((state) => ({ ...(body as object), tournament: infoStates[state] })) : eachState((state) => {
      // Home and a class page mix in what the site is on now, so only the game itself is from last year.
      const [change, season] = gameStates[state]
      if (name === 'a class') return withGame(body, [change])
      return /Home|scoreboard/.test(name) ? { ...withGame(body, [change]), hostYear: { ...hostYear, campaign: { ...campaign, donationUrl: null }, events: [] } } : withGame(body, [change, season])
    }) })),
    { name: 'Home, with sales and giving', path: /\/home$/, page: <HomePage />, body: sold((sale) => homeWith('fundraising', { hostYear: { ...hostYear, campaign: sale.campaign, events: [onHafapass(sale)] } })) },
    { name: 'the host class page', path: /\/host-year/, page: <HostYearPage />, body: sold((sale) => ({ ...hostYear, campaign: sale.campaign, events: [onHafapass(sale)], hafapass: { ...hafapass, allTicketsUrl: goto, events: [{ ...listed, ...sale.listing }] } })) },
    { name: 'a fundraiser on HåfaPass', ...detail, body: sold((sale) => ({ event: onHafapass(sale), campaign: sale.campaign, hafapass })) },
    { name: 'a fundraiser that sells for itself', ...detail, body: sold((sale) => ({ event: { ...own, ...sale.event }, campaign: sale.campaign, hafapass })) },
    { name: 'planned golf', ...detail, body: sold((sale) => ({ event: { ...own, kind: 'golf', status: 'planned', ...sale.golf }, campaign: sale.campaign, hafapass })) },
    { name: 'Tickets', path: /\/tickets$/, page: <TicketsPage />, body: sold((sale) => ({ ...tickets, tournament: sale.campaign.tournament, campaign: sale.campaign.status === 'archived' ? null : { ...tickets.campaign, tournamentId: sale.campaign.tournament?.id }, passes: [{ ...listed, ...sale.listing }], fundraiserEvents: [item({ id: 'hp-7', ticketState: 'on_sale', buyUrl: listing, ...sale.listing })] })) },
  ]
  const ages: [string, number, boolean][] = [['fresh', 0, true], ['two minutes old', 2, true], ['five minutes old', 5, true], ['offline', 0, false]]
  const cases = pages.flatMap((page) => (Object.keys(gameStates) as State[]).flatMap((state) => ages.map(([age, minutes, online]) => [page.name, state, age, page, minutes, online] as const)))

  it.each(cases)('%s, %s, %s', async (_, state, age, { path, page, at, route, body }, minutes, online) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let answer = (): Answer | Promise<Answer> => ({ body: body[state] })
    const asked = open(path, () => answer(), page, at, route)
    await waitFor(() => expect(asked).toHaveBeenCalled())
    if (state === 'open') await waitFor(() => expect(paying().length).toBeGreaterThan(0))
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    // From here the server is silent, so the page only has what it was told.
    answer = () => new Promise(() => undefined)
    if (!online) {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      await signal('offline')
    }
    for (let step = 0; step < minutes * 4; step += 1) await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })

    if (state === 'open' && age === 'fresh') return expect(paying()).not.toEqual([])
    expect(paying()).toEqual([])
    if (state === 'next year') expect(claims()).toEqual([])
    // Only an offer that stood when we last heard is worth checking on.
    const checking = document.querySelectorAll('.is-checking, a[aria-disabled="true"]').length
    if (state === 'open' && online) expect(checking).toBeGreaterThan(0)
    else expect(checking).toBe(0)
  })
})

describe('an address that was out of sight while organizers took it down', () => {
  const monday = { ...game, id: 'mon', ticketUrl: null, startTime: '2090-07-03T19:00:00+10:00' }
  const tuesday = { ...game, id: 'tue', startTime: '2090-07-04T19:00:00+10:00' }
  const round = (id: string, name: string, games: object[]) => ({ division: { id, name, slug: id, position: 1 }, rounds: [{ round: 'final', label: 'Championship', games }] })
  const many = Array.from({ length: 14 }, (_, index) => ({ ...monday, id: `m${index}`, startTime: `2090-07-${10 + index}T19:00:00+10:00` }))
  const gone = (body: unknown) => JSON.parse(JSON.stringify(body), (key, value) => (key === 'ticketUrl' ? null : value))

  it.each<[string, RegExp, unknown, ReactElement, string | RegExp, string?, string?]>([
    ['another day on Schedule', /\/schedule$/, { ...schedule, games: [monday, tuesday] }, <SchedulePage />, /July 4/],
    ['another division on Bracket', /\/bracket$/, { tournament, divisions: [round('1', 'Maroon', [monday]), round('2', 'Gold', [tuesday])] }, <BracketPage />, 'Gold'],
    ['the rest of a year', /\/schedule$/, { ...schedule, games: [tuesday, ...many] }, <HistoryDetailPage />, /Show all/, '/history/2090', '/history/:year'],
  ])('never opens with %s: it is checked first', async (_, path, body, page, button, at, route) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let answer = (): Answer | Promise<Answer> => ({ body })
    const asked = open(path, () => answer(), page, at, route)
    const tab = await screen.findByRole('button', { name: button })
    for (let step = 0; step < 20; step += 1) await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(asked).toHaveBeenCalledTimes(1)

    let reply: (value: Answer) => void = () => undefined
    answer = () => new Promise((resolve) => { reply = resolve })
    await act(async () => { tab.click() })
    expect(typedIn()).toBe(0)
    expect(screen.getByText('Checking tickets')).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(asked).toHaveBeenCalledTimes(2)
    await act(async () => { reply({ body: gone(body) }) })
    expect(typedIn()).toBe(0)
    expect(screen.queryByText('Checking tickets')).toBeNull()
  })
})
