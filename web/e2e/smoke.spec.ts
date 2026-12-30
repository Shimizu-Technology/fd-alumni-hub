import { expect, test } from '@playwright/test'
import { offlineSiteMode } from '../src/lib/siteMode'
import { useLocalPhotos } from './photos'

function attachErrorCollectors(page: import('@playwright/test').Page, { ignoreOfflineNetwork = false } = {}) {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []

  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    if (
      ignoreOfflineNetwork &&
      (text.includes('ERR_CONNECTION_REFUSED') ||
        text.includes('ERR_FAILED') ||
        text.includes('Failed to load resource') ||
        text.includes('NetworkError'))
    ) {
      return
    }
    consoleErrors.push(text)
  })

  return { pageErrors, consoleErrors }
}

const OFFLINE_ROUTES = [
  { path: '/', expectedHeading: /See you in/ },
  { path: '/host-year', expectedHeading: /Host class and fundraisers/ },
  { path: '/schedule', expectedHeading: /Schedule/i },
  { path: '/bracket', expectedHeading: /Playoff bracket/i },
  { path: '/standings', expectedHeading: /Standings/i },
  { path: '/tickets', expectedHeading: /Game tickets|Tickets/ },
  { path: '/info', expectedHeading: /Before you come/ },
  { path: '/sponsors', expectedHeading: /Sponsors/ },
  { path: '/teams', expectedHeading: /Teams/ },
  { path: '/unknown-page', expectedHeading: /Page not found/i },
  { path: '/history', expectedHeading: /Champions, 1985 to/ },
]

test.describe('FD Alumni Hub smoke suite', () => {
  for (const viewport of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 },
  ]) {
    test(`offline routes and admin finance degrade cleanly (${viewport.name})`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' })
      await useLocalPhotos(context)
      const page = await context.newPage()
      const { pageErrors, consoleErrors } = attachErrorCollectors(page, { ignoreOfflineNetwork: true })

      await page.route('**/health', (route) => route.abort('connectionrefused'))
      await page.route('**/api/v1/**', (route) => route.abort('connectionrefused'))

      for (const { path, expectedHeading } of OFFLINE_ROUTES) {
        await page.goto(path, { waitUntil: 'domcontentloaded' })
        await expect(page.locator('.site-notice--warning')).toContainText('Live scores and schedules aren’t loading right now.')
        await expect(page.locator('main')).toContainText(expectedHeading)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow, `[${viewport.name}] horizontal overflow on ${path}`).toBeLessThanOrEqual(1)
      }

      await page.goto('/admin/campaign/finance', { waitUntil: 'domcontentloaded' })
      await expect(page.locator('body')).toContainText('Admin API unavailable')

      expect(pageErrors, `[${viewport.name}] page errors`).toEqual([])
      expect(consoleErrors, `[${viewport.name}] console errors`).toEqual([])
      await context.close()
    })
  }

  test('the phone menu opens, closes and gives focus back, and nothing is pinned over the page', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
    await useLocalPhotos(context)
    const page = await context.newPage()
    const { pageErrors, consoleErrors } = attachErrorCollectors(page, { ignoreOfflineNetwork: true })

    await page.route('**/health', (route) => route.abort('connectionrefused'))
    await page.route('**/api/v1/**', (route) => route.abort('connectionrefused'))
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const menuButton = page.locator('.site-header').getByRole('button', { name: 'Menu' })
    expect((await menuButton.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await menuButton.click()
    const menu = page.getByRole('dialog', { name: 'Site menu' })
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('button', { name: 'Close menu' })).toBeFocused()
    for (const link of await menu.getByRole('link').all()) {
      expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(menuButton).toBeFocused()

    await expect(page.getByRole('heading', { name: 'Who won it' })).toBeVisible()
    const pinned = await page.evaluate(() => [...document.querySelectorAll('.site-shell *')]
      .filter((el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position) && !el.classList.contains('skip-link'))
      .map((el) => el.className))
    expect(pinned).toEqual([])

    expect(pageErrors).toEqual([])
    expect(consoleErrors).toEqual([])
    await context.close()
  })

  test('online mocked /host-year renders campaign meter and admin enforces auth gate', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })
    await useLocalPhotos(context)
    const page = await context.newPage()
    const { pageErrors, consoleErrors } = attachErrorCollectors(page)

    await page.route('**/health', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'text/plain',
        body: 'ok',
      }),
    )
    await page.route('**/api/v1/**', (route) =>
      route.fulfill({
        status: 404,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Not mocked' }),
      }),
    )
    await page.route('**/api/v1/public/site-mode', (route) =>
      route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { siteMode: offlineSiteMode, alerts: [] } }),
    )
    await page.route('**/api/v1/public/host-year*', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({
          campaign: {
            id: '1',
            slug: '2027-class-of-2017',
            title: 'Class of 2017 Host Year',
            tagline: 'Road to Summer 2027',
            description: 'Official fundraising hub.',
            status: 'active',
            featured: true,
            countdownTargetAt: '2027-06-25T08:00:00Z',
            countdownLabel: 'Tip-off 2027',
            heroImageUrl: null,
            donationUrl: 'https://example.org/donate',
            donationInstructions: null,
            golfUrl: 'https://fd-golf.shimizu-technology.com',
            tournament: { id: '1', name: 'FD Alumni Basketball Tournament', year: 2027, startDate: '2027-06-25', endDate: '2027-07-16', status: 'upcoming' },
            hostClass: { id: '1', key: '17', routeKey: '17', graduationYear: 2017, displayName: 'Class of 2017', shortLabel: "'17" },
            meter: { enabled: true, goalCents: 3000000, raisedCents: 540000, percent: 18, updatedAt: '2026-11-22T06:00:00Z' },
          },
          events: [],
          posts: [],
          hafapass: { available: false, stale: false, fetchedAt: null, allTicketsUrl: null, events: [] },
        }),
      }),
    )

    await page.goto('/host-year', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('main')).toContainText('The Class of 2017 is hosting.')
    await expect(page.locator('main')).toContainText('$5,400')

    await page.goto('/admin/campaign/finance', { waitUntil: 'domcontentloaded' })
    // CI builds without Clerk keys ("Access pending"); local builds with VITE_CLERK_PUBLISHABLE_KEY render sign-in gate
    await expect(page.locator('body')).toContainText(/Access pending|sign in/i)

    expect(pageErrors).toEqual([])
    expect(consoleErrors).toEqual([])
    await context.close()
  })

  test('online mocked /tickets renders stale badge fallback and shows the quick links when live', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
    await useLocalPhotos(context)
    const page = await context.newPage()
    const { pageErrors, consoleErrors } = attachErrorCollectors(page)

    await page.route('**/health', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'text/plain',
        body: 'ok',
      }),
    )
    await page.route('**/api/v1/public/site-mode', (route) => {
      const links = [{ to: '/today', label: 'Tonight' }, { to: '/schedule', label: 'Schedule' }, { to: '/tickets', label: 'Tickets' }]
      return route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: { siteMode: { ...offlineSiteMode, mode: 'tournament_live', navItems: links, mobileBottomNav: [...links, { to: null, label: 'More' }] }, alerts: [] },
      })
    })
    await page.route('**/api/v1/public/host-year*', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { campaign: { tournament: { id: '1' } } } }))
    await page.route('**/api/v1/public/tickets*', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({
          tournament: { id: '1', name: 'FD Alumni 2027', year: 2027, startDate: '2027-06-25', endDate: '2027-07-16', status: 'live' },
          campaign: { slug: '2027-class-of-2017', title: 'Class of 2017 Host Year', allTicketsUrl: 'https://hafapass.shimizu-technology.com/go/fd2027' },
          hafapass: { available: true, stale: true, fetchedAt: '2027-06-25T05:00:00Z' },
          passes: [
            {
              id: 'pass-1',
              slug: 'fd-2027-pass',
              title: 'FD 2027 All-Tournament Pass',
              shortDescription: 'Entry for every night of tournament play.',
              startsAt: '2027-06-25T08:00:00Z',
              endsAt: null,
              venueName: 'FD Phoenix Center',
              venueCity: 'Mangilao',
              organizerSlug: 'fdaa-guam',
              isPass: true,
              seriesSlug: null,
              ticketState: null,
              minAllInPriceCents: null,
              ticketTypes: [],
              availabilityLabel: 'Check availability on HåfaPass',
              buyUrl: 'https://hafapass.shimizu-technology.com/go/fd2027',
            },
          ],
          gameNights: [],
          otherEvents: [],
          fundraiserEvents: [],
          doorInfo: {
            venue: 'Father Duenas Phoenix Center (Mangilao, Guam)',
            doorsOpenNote: 'Doors open 45 minutes before tip-off.',
            paymentNote: 'Digital and walk-up tickets available.',
            reentryNote: 'Keep your pass visible for re-entry.',
            tournamentYear: 2027,
          },
        }),
      }),
    )

    await page.goto('/tickets', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('main')).toContainText('FD 2027 All-Tournament Pass')
    await expect(page.locator('main')).toContainText('Check price and availability on HåfaPass')
    await expect(page.locator('main')).toContainText('At the door')

    const nav = page.getByRole('navigation', { name: 'Tournament quick links' })
    await expect(nav).toContainText('Tonight')
    await expect(nav).toContainText('Tickets')

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)
    expect(pageErrors).toEqual([])
    expect(consoleErrors).toEqual([])
    await context.close()
  })

  test('Tonight and Bracket keep game-night controls and matchups usable from phone to desktop', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
    await useLocalPhotos(context)
    const page = await context.newPage()
    const { pageErrors, consoleErrors } = attachErrorCollectors(page)

    await page.route('**/health', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'text/plain',
        body: 'ok',
      }),
    )
    await page.route('**/api/v1/public/site-mode', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({
          siteMode: { ...offlineSiteMode, mode: 'tournament_live', tournament: { id: '1', name: 'FD Alumni 2027', year: 2027, startDate: '2027-06-25', endDate: '2027-07-16', status: 'live' } },
          alerts: [
            {
              id: 'alert-1',
              tournamentId: '1',
              severity: 'urgent',
              title: 'Typhoon Delay',
              message: 'Tip-off moved back 1 hour due to heavy rain.',
              active: true,
              startsAt: null,
              expiresAt: null,
            },
          ],
        }),
      }),
    )
    await page.route('**/api/v1/public/bracket*', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({
          tournament: { id: '1', name: 'FD Alumni 2027', year: 2027, startDate: '2027-06-25', endDate: '2027-07-16', status: 'live' },
          divisions: [
            {
              division: { id: '10', name: 'Maroon', slug: 'maroon', position: 1 },
              rounds: [
                {
                  round: 'quarterfinal',
                  label: 'Quarterfinals',
                  games: [
                    {
                      id: '101',
                      tournamentId: '1',
                      homeTeamId: '1',
                      awayTeamId: '2',
                      startTime: '2027-07-12T09:00:00Z',
                      venue: 'FD Phoenix Center',
                      status: 'final',
                      phase: 'playoff',
                      bracketCode: 'MQF1',
                      bracketRound: 'quarterfinal',
                      bracketSlot: 1,
                      homeScore: 81,
                      awayScore: 73,
                      streamUrl: null,
                      ticketUrl: null,
                      notes: null,
                      division: 'Maroon',
                      homeTeam: { id: '1', displayName: 'Class of 2017', classYearLabel: '2017', classCohorts: [], division: 'Maroon' },
                      awayTeam: { id: '2', displayName: 'Class of 2018', classYearLabel: '2018', classCohorts: [], division: 'Maroon' },
                    },
                  ],
                },
                {
                  round: 'semifinal',
                  label: 'Semifinals',
                  games: [
                    {
                      id: '102',
                      tournamentId: '1',
                      homeTeamId: '1',
                      awayTeamId: '3',
                      startTime: '2027-07-14T09:00:00Z',
                      venue: 'FD Phoenix Center',
                      status: 'scheduled',
                      phase: 'playoff',
                      bracketCode: 'MSF1',
                      bracketRound: 'semifinal',
                      bracketSlot: 1,
                      homeScore: null,
                      awayScore: null,
                      streamUrl: null,
                      ticketUrl: null,
                      notes: null,
                      division: 'Maroon',
                      placeholder: true,
                      homeTeam: { id: '1', displayName: 'Class of 2017', classYearLabel: '2017', classCohorts: [], division: 'Maroon' },
                      awayTeam: { id: '3', displayName: 'Winner MQF2', classYearLabel: 'WMQF2', classCohorts: [], division: 'Maroon' },
                    },
                  ],
                },
              ],
            },
          ],
        }),
      }),
    )
    const scheduledDates = ['2027-07-12', '2027-07-14', '2027-07-15', '2027-07-16', '2027-07-17', '2027-07-18']
    await page.route('**/api/v1/public/today*', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({
          tournament: { id: '1', name: 'FD Alumni 2027', year: 2027, startDate: '2027-06-25', endDate: '2027-07-16', status: 'live' },
          date: '2027-07-12',
          scheduledDates,
          gameDayNote: {
            hostSpotlight: { headline: 'Meet tonight’s hosts', photoUrl: '/icon-192.png' },
            photos: [
              { url: '/icon-192.png', caption: 'Opening-night flyer' },
              { url: '/icon-512.png', caption: 'Team introductions' },
              { url: '//untrusted.example/flyer.png' },
            ],
          },
          alerts: [],
          fallbackTicketUrl: 'https://hafapass.shimizu-technology.com/go/fd2027',
          games: [
            {
              id: '201',
              tournamentId: '1',
              homeTeamId: '1',
              awayTeamId: '2',
              startTime: '2027-07-12T09:00:00Z',
              venue: 'FD Phoenix Center',
              status: 'delayed',
              statusNote: 'Delayed 60 minutes due to power flicker',
              homeScore: 42,
              awayScore: 39,
              streamUrl: null,
              ticketUrl: null,
              notes: null,
              division: 'Maroon',
              bracketCode: null,
              homeTeam: { id: '1', displayName: 'Class of 2017', classYearLabel: '2017', classCohorts: [], division: 'Maroon' },
              awayTeam: { id: '2', displayName: 'Class of 2018', classYearLabel: '2018', classCohorts: [], division: 'Maroon' },
            },
          ],
          predictionPolls: [],
          sponsors: [],
          lastUpdatedAt: '2027-07-12T09:05:00Z',
        }),
      }),
    )

    await page.goto('/bracket', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('alert')).toContainText('Typhoon Delay')
    const bracket = page.getByRole('region', { name: 'Maroon bracket' })
    const pageOverflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(bracket.getByRole('heading', { name: 'Quarterfinals' })).toBeVisible()
      await expect(bracket.getByRole('heading', { name: 'Semifinals' })).toBeVisible()
      await expect(bracket.locator('.game-row')).toHaveCount(2)
      await expect(bracket.locator('.is-winner')).toContainText('2017')
      await expect(bracket.locator('.is-winner')).toContainText('81')
      // Nobody has won the other quarterfinal, so its slot is not a link to a team.
      await expect(bracket.locator('.game-side-tbd')).toHaveCount(1)
      expect(await pageOverflow()).toBe(0)
    }

    await page.goto('/today', { waitUntil: 'domcontentloaded' })
    const sides = page.locator('.game-side')
    await expect(sides).toHaveCount(2)
    await expect(sides.nth(0)).toContainText('39')
    await expect(sides.nth(1)).toContainText('42')
    await expect(page.locator('main')).toContainText('Delayed 60 minutes due to power flicker')
    await expect(page.locator('main')).toContainText('Tournament tickets')
    await expect(page.getByRole('button', { name: 'Mon, Jul 12' })).toHaveAttribute('aria-pressed', 'true')
    for (const heading of ['Also tonight', 'Good to know', 'Food and drinks', 'Fundraisers', 'Thank you to our sponsors']) {
      await expect(page.locator('main').getByRole('heading', { name: heading })).toHaveCount(0)
    }

    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      expect(await pageOverflow()).toBe(0)
      await expect(page.getByRole('button', { name: /Open photo or flyer/ })).toHaveCount(2)
      const opener = page.getByRole('button', { name: /Open photo or flyer 1, Opening-night flyer/ })
      await opener.click()
      const lightbox = page.getByRole('dialog', { name: 'photo or flyer' })
      await expect(lightbox.getByRole('button', { name: 'Close' })).toBeFocused()
      await expect(lightbox.getByText('Opening-night flyer')).toBeVisible()
      await page.keyboard.press('ArrowRight')
      await expect(lightbox.getByText('Team introductions')).toBeVisible()
      await page.keyboard.press('ArrowLeft')
      await expect(lightbox.getByText('Opening-night flyer')).toBeVisible()
      await lightbox.getByRole('button', { name: 'Next' }).click()
      await expect(lightbox.getByText('Team introductions')).toBeVisible()
      await lightbox.getByRole('button', { name: 'Previous' }).click()
      await expect(lightbox.getByText('Opening-night flyer')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(lightbox).toBeHidden()
      await expect(opener).toBeFocused()
      await opener.click()
      await page.mouse.click(1, 1)
      await expect(lightbox).toBeHidden()
      await expect(opener).toBeFocused()
    }
    await page.setViewportSize({ width: 320, height: 844 })

    await page.route('**/api/v1/public/today?**', (route) => {
      const date = new URL(route.request().url()).searchParams.get('date')
      const restDay = date === '2027-07-11'
      return route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: {
          date, scheduledDates, requestedDate: date, resolvedDate: date, isRestDay: restDay,
          nextScheduledDate: restDay ? '2027-07-12' : null,
          games: [], predictionPolls: [], linkedCampaignEvents: [], updates: [],
          gameDayNote: restDay ? null : { menuItems: [{ name: 'BBQ plate', price: '$12', available: false }] },
        },
      })
    })
    await page.getByRole('button', { name: 'Wed, Jul 14' }).click()
    await expect(page).toHaveURL(/date=2027-07-14/)
    await expect(page.getByRole('button', { name: 'Wed, Jul 14' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('BBQ plate')).toBeVisible()
    await page.getByLabel('Look up another date').fill('2027-07-11')
    await expect(page.getByRole('heading', { name: 'First games Monday, July 12' })).toBeVisible()
    await page.getByRole('button', { name: 'See opening night' }).click()
    await expect(page).toHaveURL(/date=2027-07-12/)
    await expect(page.getByText('BBQ plate')).toBeVisible()
    await expect(page.getByText('Sold out')).toBeVisible()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('button', { name: 'Mon, Jul 12' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('BBQ plate')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)


    expect(pageErrors).toEqual([])
    expect(consoleErrors).toEqual([])
    await context.close()
  })
})

test('published teams can be searched, filtered and opened from the desktop season navigation', async ({ page }) => {
  await useLocalPhotos(page)
  await page.setViewportSize({ width: 1024, height: 768 })
  const tournament = { id: '1', year: 2027, name: 'Alumni Tournament', startDate: '2027-07-03', endDate: '2027-07-24', status: 'upcoming' }
  const links = [
    { label: 'Home', to: '/' }, { label: 'Schedule', to: '/schedule' }, { label: 'Teams', to: '/teams' },
    { label: 'Tickets', to: '/tickets' }, { label: 'History', to: '/history' },
  ]
  const siteMode = { ...offlineSiteMode, tournament, mode: 'schedule_ready', navItems: links, schedulePublished: true }
  const classCohort = { id: '1', key: '16', routeKey: '16', displayName: 'Class of 2016', graduationYear: 2016, shortLabel: "'16" }
  const team = { id: '1', tournamentId: tournament.id, displayName: 'Class of 2016', classYearLabel: '2016', division: 'Maroon', classCohorts: [classCohort] }
  const other = { id: '2', tournamentId: tournament.id, displayName: 'Class of 2018', classYearLabel: '2018', division: 'Gold', classCohorts: [] }
  // The search box only shows once there are enough teams to need it.
  const more = Array.from({ length: 8 }, (_, index) => ({ ...other, id: String(index + 3), displayName: `Class of ${2001 + index}`, classYearLabel: String(2001 + index) }))
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'x-fd-voter-token' }
  await page.route('**/health', (route) => route.fulfill({ headers, body: 'ok' }))
  await page.route('**/api/v1/public/home', (route) => route.fulfill({
    headers,
    json: { siteMode, tournament, championRecords: [], todayGames: [], liveGames: [], latestNews: [], gameDayNote: null, predictionPolls: [], alerts: [] },
  }))
  await page.route('**/api/v1/public/teams', (route) => route.fulfill({
    headers, json: { tournament, teams: [team, other, ...more], divisions: ['Gold', 'Maroon'], schedulePublished: true },
  }))
  await page.route('**/api/v1/public/teams/1', (route) => route.fulfill({
    headers, json: { tournament, team, standing: null, games: [], articles: [], titleRecords: [] },
  }))
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Primary navigation' })
  await expect(nav.getByRole('link')).toHaveCount(5)
  await nav.getByRole('link', { name: 'Teams', exact: true }).click()
  await expect(page.getByRole('heading', { name: '2027 teams' })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Find a team' }).fill('2018')
  await expect(page.locator('a[href="/teams/2"]')).toBeVisible()
  await expect(page.locator('a[href="/teams/1"]')).toHaveCount(0)
  await page.getByRole('searchbox', { name: 'Find a team' }).clear()
  await page.getByRole('group', { name: 'Division' }).getByRole('button', { name: 'Maroon' }).click()
  await expect(page.locator('a[href="/teams/2"]')).toHaveCount(0)
  await page.locator('a[href="/teams/1"]').click()
  await expect(page.getByRole('heading', { name: 'Team 2016', level: 1 })).toBeVisible()
  await expect(page.locator('a[href="/classes/16"]')).toBeVisible()
})
