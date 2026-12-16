import { expect, test, type Page } from '@playwright/test'
import { offlineSiteMode, type SiteModeName } from '../src/lib/siteMode'

const MOBILE_VIEWPORT = { width: 390, height: 844 }
const DESKTOP_VIEWPORT = { width: 1440, height: 900 }

function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []

  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  return { pageErrors, consoleErrors }
}

const tournament = {
  id: '2027',
  name: '2027 FD Alumni Basketball Tournament',
  year: 2027,
  startDate: '2027-06-25',
  endDate: '2027-07-16',
  status: 'upcoming',
}

const hostCampaign = {
  id: '1',
  slug: 'co2017-host-year',
  title: 'Class of 2017 Host Year',
  tagline: 'Road to Summer 2027 at The Jungle',
  description: 'Support the Class of 2017 host year through alumni fundraisers, golf, and sponsorships.',
  status: 'active',
  featured: true,
  countdownTargetAt: '2027-06-25T08:00:00Z',
  countdownLabel: 'Countdown to tip-off',
  heroImageUrl: null,
  donationUrl: 'https://example.com/donate',
  donationInstructions: 'Donate online or reach out to any Class of 2017 committee member.',
  golfUrl: 'https://example.com/golf',
  tournament,
  hostClass: {
    id: '17',
    key: '17',
    routeKey: '17',
    graduationYear: 2017,
    displayName: 'Class of 2017',
    shortLabel: "'17",
  },
  meter: {
    enabled: true,
    goalCents: 3_000_000,
    raisedCents: 620_500,
    percent: 20.7,
    goalReached: false,
    updatedAt: '2026-11-24T00:00:00Z',
  },
}

const hostYearPayload = {
  campaign: hostCampaign,
  events: [
    {
      id: '20',
      title: 'FD Alumni Golf Tournament',
      kind: 'golf',
      status: 'upcoming',
      startsAt: '2027-04-12T21:00:00Z',
      endsAt: null,
      dateLabel: 'Apr 12',
      venue: 'Starts Guam Golf Resort',
      description: 'Four-person scramble supporting the 2027 host year.',
      imageUrl: null,
      recapNotes: null,
      recapHighlights: null,
      raisedDisplay: null,
      recapPhotos: [],
      externalUrl: 'https://example.com/golf',
      ctaLabel: 'Register team',
      hafapassEventId: null,
      hafapassEventSlug: null,
      hafapassDistributionCode: null,
      position: 1,
      hafapass: null,
    },
  ],
  posts: [
    {
      id: 'p1',
      title: 'Host year kickoff update',
      body: 'Thank you to everyone who joined us at our first fundraiser.',
      imageUrl: null,
      pinned: true,
      publishedAt: '2026-11-25T00:00:00Z',
      authorName: 'Class of 2017',
    },
  ],
  hafapass: {
    available: true,
    stale: false,
    fetchedAt: '2026-11-25T00:00:00Z',
    allTicketsUrl: 'https://hafapass.com/fd-alumni',
    events: [],
  },
}

function makeGame(id: string, status: 'live' | 'scheduled' | 'final', away: string, home: string, awayScore: number | null, homeScore: number | null) {
  return {
    id,
    tournamentId: '2027',
    homeTeamId: `h-${id}`,
    awayTeamId: `a-${id}`,
    homeTeam: { id: `h-${id}`, divisionId: 'maroon', displayName: home, division: 'Maroon', classYearLabel: home, classCohorts: [] },
    awayTeam: { id: `a-${id}`, divisionId: 'maroon', displayName: away, division: 'Maroon', classYearLabel: away, classCohorts: [] },
    status,
    startTime: '2027-06-28T09:00:00Z',
    venue: 'The Jungle (FD Gym)',
    homeScore,
    awayScore,
    streamUrl: null,
    ticketUrl: null,
    notes: null,
    division: 'Maroon',
    bracketCode: null,
  }
}

function buildHomePayload(mode: SiteModeName) {
  const baseMode = {
    ...offlineSiteMode,
    mode,
    tournament,
    hostCampaign,
    schedulePublished: mode !== 'fundraising',
    recap: mode === 'tournament_recap'
      ? { headline: 'From tip-off to the trophy', summary: 'Class of 2017 hosted a packed summer at The Jungle.', handoffBannerEnabled: true }
      : { headline: null, summary: null, handoffBannerEnabled: false },
    sections: {
      ...offlineSiteMode.sections,
      fundraisers: mode === 'fundraising' || mode === 'schedule_ready' || mode === 'tournament_recap',
      tonight: mode === 'tournament_live',
      schedule: mode === 'schedule_ready' || mode === 'tournament_live',
      teams: mode === 'schedule_ready' || mode === 'tournament_live',
      standings: mode === 'tournament_live',
      bracket: mode === 'schedule_ready' || mode === 'tournament_live',
      tickets: mode === 'schedule_ready' || mode === 'tournament_live',
      recap: mode === 'tournament_recap',
    },
    navItems: mode === 'fundraising'
      ? offlineSiteMode.navItems
      : mode === 'schedule_ready'
        ? [
            { label: 'Home', to: '/' },
            { label: 'Schedule', to: '/schedule' },
            { label: 'Teams', to: '/teams' },
            { label: 'Tickets', to: '/tickets' },
            { label: 'History', to: '/history' },
          ]
        : mode === 'tournament_live'
          ? [
              { label: 'Tonight', to: '/today' },
              { label: 'Schedule', to: '/schedule' },
              { label: 'Standings', to: '/standings' },
              { label: 'Bracket', to: '/bracket' },
              { label: 'History', to: '/history' },
            ]
          : [
              { label: 'Home', to: '/' },
              { label: 'History', to: '/history' },
              { label: 'Fundraisers', to: '/host-year' },
            ],
    mobileBottomNav: mode === 'fundraising'
      ? offlineSiteMode.mobileBottomNav
      : [
          { label: 'Home', to: '/' },
          { label: mode === 'tournament_live' ? 'Tonight' : 'Schedule', to: mode === 'tournament_live' ? '/today' : '/schedule' },
          { label: 'History', to: '/history' },
          { label: 'More', to: null },
        ],
  }

  const liveGame = makeGame('g-live', 'live', 'Class of 2006', 'Class of 2017', 48, 51)
  const unscoredOne = makeGame('g-sched-1', 'scheduled', 'Class of 2012', 'Class of 2015', null, null)
  const unscoredTwo = makeGame('g-sched-2', 'scheduled', 'Class of 2018', 'Class of 2020', null, null)

  return {
    siteMode: baseMode,
    tournament,
    upcomingOrLiveTournament: tournament,
    latestResultsTournament: null,
    hostYear: mode === 'fundraising' ? hostYearPayload : null,
    schedulePreview: mode === 'schedule_ready' ? [unscoredOne, unscoredTwo] : [],
    liveGames: mode === 'tournament_live' ? [liveGame] : [],
    todayGames: mode === 'tournament_live' ? [liveGame, unscoredOne, unscoredTwo] : [],
    gameDayNote: mode === 'tournament_live'
      ? {
          id: 'note-1',
          tournamentId: '2027',
          date: '2027-06-28',
          active: true,
          hostClass: null,
          foodMenu: null,
          announcement: 'Doors open at 5:30 PM.',
          sponsorShoutout: null,
          hostSpotlight: { hostClassLabel: 'Class of 2017' },
          menuItems: [{ name: 'BBQ Chicken Plate', price: '$12', available: true }],
        }
      : null,
    alerts: mode === 'tournament_live' || mode === 'schedule_ready'
      ? [
          {
            id: 'alert-1',
            tournamentId: '2027',
            severity: 'warning',
            title: 'Parking notice',
            message: 'Use the west campus lot for evening tip-offs.',
            active: true,
            startsAt: null,
            expiresAt: null,
          },
        ]
      : [],
    championRecords: mode === 'tournament_recap'
      ? [
          {
            id: 'champ-2027',
            tournamentId: '2027',
            year: 2027,
            editionLabel: '2027 Maroon',
            label: '2027 Maroon',
            bracket: 'maroon',
            championLabel: 'Class of 2017',
            championKey: '17',
            championComponents: ['17'],
            creditedClasses: [],
            runnerUpLabel: 'Class of 2016',
            runnerUpKey: '16',
            score: '72-68',
            source: 'FDAA',
            sourceUrl: null,
            notes: null,
            status: 'completed',
            primary: true,
            position: 1,
          },
        ]
      : [],
    latestNews: [],
    predictionPolls: [],
  }
}

async function mockApiForMode(page: Page, mode: SiteModeName, delayMs = 0) {
  const payload = buildHomePayload(mode)

  await page.route('**/health', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'text/plain',
      body: 'ok',
    }),
  )
  await page.route('**/api/v1/public/home*', async (route) => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs))
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: payload,
    })
  })
  await page.route('**/api/v1/public/site-mode*', async (route) => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs))
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { siteMode: payload.siteMode, alerts: payload.alerts },
    })
  })
  await page.route('**/api/v1/public/schedule*', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { tournament: null, games: [], teams: [], divisions: [], phases: [] },
    }),
  )
  await page.route('**/api/v1/public/standings*', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { tournament: null, standings: [], divisions: [], divisionStandings: [], scoreCoverage: { scoredGames: 0, totalGames: 0, percent: 0 } },
    }),
  )
  await page.route('**/api/v1/public/today*', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: {
        tournament: null,
        date: '2026-12-09',
        scheduledDates: [],
        requestedDate: '2026-12-09',
        resolvedDate: '2026-12-09',
        nextScheduledDate: null,
        isRestDay: true,
        games: [],
        linkedCampaignEvents: [],
        sponsors: [],
        lastUpdatedAt: null,
        alerts: [],
        gameDayNote: null,
        updates: [],
        predictionPolls: [],
      },
    }),
  )
  await page.route('**/api/v1/public/bracket*', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { tournament: null, divisions: [] },
    }),
  )
  await page.route('**/api/v1/public/teams*', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { tournament: payload.tournament, teams: [], divisions: ['Maroon'], schedulePublished: mode !== 'fundraising' },
    }),
  )
  await page.route('**/api/v1/public/media-assets*', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { tournament: payload.tournament, mediaAssets: [] },
    }),
  )
  await page.route('**/api/v1/public/info*', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: {
        tournament: payload.tournament,
        infoGuide: {
          venueName: 'The Jungle (FD Gym)',
          venueAddress: 'Mangilao, Guam',
          ticketSourceName: 'HåfaPass',
          ticketSourceUrl: '/tickets',
          ticketSummary: 'Official tickets post on HåfaPass.',
          doorInfo: 'Doors open 30 minutes before tip-off.',
          eligibilityHighlights: ['FD alumni only.'],
          gameRuleHighlights: ['Two 20-minute halves.'],
          conductHighlights: ['Respect officials and fans.'],
          bylawDisclaimer: 'Follow official tournament bylaws.',
        },
      },
    }),
  )
}

const ALL_MODES: SiteModeName[] = ['fundraising', 'schedule_ready', 'tournament_live', 'tournament_recap']

const HOME_LAYOUT_CASES = [MOBILE_VIEWPORT, DESKTOP_VIEWPORT].flatMap(
  (viewport) => ALL_MODES.map((mode) => ({ mode, viewport })),
)

test.describe('Home layout, overflow, CLS, and off-season states', () => {
  for (const { mode, viewport } of HOME_LAYOUT_CASES) {
    test(`home renders with zero horizontal overflow and CLS < 0.1 in ${mode} mode at ${viewport.width}x${viewport.height}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' })
      const page = await context.newPage()
      const { pageErrors, consoleErrors } = attachErrorCollectors(page)

      await page.addInitScript(() => {
        const w = window as Window & { __cls?: number; __clsEntries?: Array<{ value: number; sources: string[] }> }
        w.__cls = 0
        w.__clsEntries = []
        try {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              const shift = entry as PerformanceEntry & {
                hadRecentInput?: boolean
                value?: number
                sources?: Array<{ node?: Element | null }>
              }
              if (!shift.hadRecentInput && typeof shift.value === 'number') {
                w.__cls = (w.__cls || 0) + shift.value
                w.__clsEntries?.push({
                  value: shift.value,
                  sources: (shift.sources || []).map((s) => {
                    const n = s.node
                    return n ? `${String(n.nodeName || '').toLowerCase()}.${String((n as Element).className || '').trim()}` : 'null'
                  }),
                })
              }
            }
          }).observe({ type: 'layout-shift', buffered: true })
        } catch {
          // Layout shift API unsupported
        }
      })

      await mockApiForMode(page, mode, 150)
      await page.goto('/', { waitUntil: 'domcontentloaded' })

      if (mode === 'fundraising') {
        await expect(page.getByRole('heading', { name: 'Class of 2017 Host Year' })).toBeVisible()
        await expect(page.locator('.host-hero-card .btn.primary')).toHaveCount(1)
        await expect(page.getByText('1 post')).toBeVisible()
        const meterTop = await page.locator('.host-meter-panel').evaluate((el) => el.getBoundingClientRect().top)
        if (viewport === MOBILE_VIEWPORT) {
          expect(meterTop, 'Fundraising meter top should sit inside the first 390x844 screen').toBeLessThan(740)
        }
        await expect(page.locator('.host-meter-panel.host-meter--filled')).toBeVisible()
      } else if (mode === 'schedule_ready') {
        await expect(page.getByRole('heading', { name: /2027 Tournament Schedule/i })).toBeVisible()
      } else if (mode === 'tournament_live') {
        await expect(page.getByRole('heading', { name: 'The Jungle Scoreboard' })).toBeVisible()
        await expect(page.locator('.broadcast-game')).toHaveCount(3)
      } else {
        await expect(page.getByRole('heading', { name: 'From tip-off to the trophy' })).toBeVisible()
      }

      // Let any late layout settles flush before measuring CLS and overflow.
      await page.waitForTimeout(200)

      const metrics = await page.evaluate(() => {
        const wordmark = document.querySelector('.public-brand strong') as HTMLElement | null
        const footerLinkHeights = Array.from(document.querySelectorAll('.site-footer .footer-links a'))
          .map((el) => ({ text: el.textContent?.trim() || '', height: el.getBoundingClientRect().height }))
        const eyebrowCount = document.querySelectorAll('main .eyebrow').length
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          cls: (window as Window & { __cls?: number }).__cls ?? 0,
          entries: (window as Window & { __clsEntries?: unknown[] }).__clsEntries ?? [],
          wordmarkOverflow: wordmark ? wordmark.scrollWidth - wordmark.clientWidth : -1,
          wordmarkShortVisible: Boolean(
            document.querySelector('.brand-wordmark-short')
              && getComputedStyle(document.querySelector('.brand-wordmark-short')!).display !== 'none',
          ),
          footerLinkHeights,
          eyebrowCount,
        }
      })

      expect(metrics.overflow, `horizontal overflow in ${mode} mode`).toBeLessThanOrEqual(1)
      expect(metrics.cls, `CLS in ${mode} mode (${JSON.stringify(metrics.entries)})`).toBeLessThan(0.1)
      if (mode === 'tournament_live' || mode === 'fundraising') {
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        const row = page.locator(mode === 'tournament_live' ? '.home-tonight-panel > .section-heading' : '.host-meter-head')
        const heights = await row.evaluate((row) => {
          const title = row.querySelector('h2')!
          const final = row.getBoundingClientRect().height
          // Exercise the wider fallback used while the condensed display font is in flight.
          title.style.fontFamily = 'var(--arena-sans)'
          const fallback = row.getBoundingClientRect().height
          title.style.removeProperty('font-family')
          return { final, fallback }
        })
        expect(heights.fallback, 'the heading row reserves the same height before the display font loads')
          .toBeCloseTo(heights.final)
      }
      if (viewport === MOBILE_VIEWPORT) {
        expect(metrics.wordmarkShortVisible, `compact header wordmark visible at 390px in ${mode}`).toBe(true)
        expect(metrics.wordmarkOverflow, `header wordmark does not truncate in ${mode}`).toBeLessThanOrEqual(0)
        expect(metrics.footerLinkHeights.length).toBeGreaterThan(0)
        for (const link of metrics.footerLinkHeights) {
          expect(link.height, `footer link "${link.text}" touch height in ${mode}`).toBeGreaterThanOrEqual(44)
        }
      }
      expect(metrics.eyebrowCount, `no eyebrow labels above home headings in ${mode}`).toBe(0)
      expect(pageErrors, `page errors in ${mode} mode`).toEqual([])
      expect(consoleErrors, `console errors in ${mode} mode`).toEqual([])
      await context.close()
    })
  }

  test('recap mode with zero champion records renders Season Archive & Highlights cleanly at 390x844 and 1440x900', async ({ browser }) => {
    for (const viewport of [MOBILE_VIEWPORT, DESKTOP_VIEWPORT]) {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' })
      const page = await context.newPage()
      const { pageErrors, consoleErrors } = attachErrorCollectors(page)

      await mockApiForMode(page, 'tournament_recap')
      const emptyRecapPayload = {
        ...buildHomePayload('tournament_recap'),
        championRecords: [],
      }
      await page.route('**/api/v1/public/home*', async (route) => {
        await route.fulfill({
          status: 200,
          headers: { 'access-control-allow-origin': '*' },
          json: emptyRecapPayload,
        })
      })

      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: '2027 Season Archive' })).toBeVisible()
      await expect(page.locator('.recap-archive-panel a[href="/history/2027"]').first()).toBeVisible()
      await expect(page.locator('.recap-archive-panel a[href="/history"]').first()).toBeVisible()
      await expect(page.locator('.recap-archive-panel a[href="/gallery"]').first()).toBeVisible()

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `horizontal overflow at ${viewport.width}px in empty recap mode`).toBeLessThanOrEqual(1)
      expect(pageErrors).toEqual([])
      expect(consoleErrors).toEqual([])
      await context.close()
    }
  })

  test('home page maintains consolidated <=6 font sizes, minimal resting shadows, and non-truncating wordmark at 320px, 390px, and 1440px', async ({ browser }) => {
    for (const viewport of [{ width: 320, height: 568 }, MOBILE_VIEWPORT, { width: 1440, height: 900 }]) {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' })
      const page = await context.newPage()
      const { pageErrors, consoleErrors } = attachErrorCollectors(page)

      await mockApiForMode(page, 'fundraising')
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: 'Class of 2017 Host Year' })).toBeVisible()
      await page.waitForTimeout(150)

      const audit = await page.evaluate(() => {
        const fontSizes = new Set<string>()
        let minFontSize = Infinity
        let restingShadowCount = 0

        const elements = Array.from(document.querySelectorAll('.site-shell, .site-shell *'))
        for (const el of elements) {
          if (!(el instanceof HTMLElement)) continue
          if (el.closest('.sr-only') || el.classList.contains('sr-only') || el.classList.contains('skip-link')) continue
          const style = getComputedStyle(el)
          if (style.display === 'none' || style.visibility === 'hidden') continue
          const rect = el.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) continue

          if (style.boxShadow && style.boxShadow !== 'none') {
            restingShadowCount += 1
          }

          const hasDirectText = Array.from(el.childNodes).some(
            (node) => node.nodeType === Node.TEXT_NODE && (node.textContent || '').trim().length > 0,
          )
          if (hasDirectText) {
            const px = parseFloat(style.fontSize)
            if (Number.isFinite(px)) {
              fontSizes.add(`${Math.round(px * 10) / 10}px`)
              if (px < minFontSize) minFontSize = px
            }
          }
        }

        const wordmark = document.querySelector('.public-brand strong') as HTMLElement | null
        return {
          distinctFontSizes: Array.from(fontSizes).sort((a, b) => parseFloat(a) - parseFloat(b)),
          minFontSize,
          restingShadowCount,
          wordmarkOverflow: wordmark ? wordmark.scrollWidth - wordmark.clientWidth : -1,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        }
      })

      expect(audit.overflow, `horizontal overflow at ${viewport.width}px`).toBeLessThanOrEqual(1)
      expect(audit.wordmarkOverflow, `header wordmark overflow at ${viewport.width}px`).toBeLessThanOrEqual(0)
      expect(
        audit.distinctFontSizes.length,
        `distinct font sizes at ${viewport.width}px: ${audit.distinctFontSizes.join(', ')}`,
      ).toBeLessThanOrEqual(6)
      expect(audit.minFontSize, `minimum metadata font size at ${viewport.width}px`).toBeGreaterThanOrEqual(12)
      // Desktop: 0 resting shadows; Mobile: <= 1 (floating fixed bottom nav bar only)
      expect(
        audit.restingShadowCount,
        `resting box-shadow count at ${viewport.width}px`,
      ).toBeLessThanOrEqual(viewport.width <= 768 ? 1 : 0)
      expect(pageErrors).toEqual([])
      expect(consoleErrors).toEqual([])
      await context.close()
    }
  })

  test('off-season routes render clean alumni empty states with zero overflow at 390x844', async ({ browser }) => {
    const context = await browser.newContext({ viewport: MOBILE_VIEWPORT, serviceWorkers: 'block' })
    const page = await context.newPage()
    const { pageErrors, consoleErrors } = attachErrorCollectors(page)

    await mockApiForMode(page, 'fundraising')

    const routes = [
      { path: '/schedule', heading: /schedule hasn’t been published yet/i },
      { path: '/standings', heading: /Division standings aren’t posted yet/i },
      { path: '/today', heading: /Tonight at The Jungle isn’t active yet/i },
      { path: '/bracket', heading: /Playoff bracket isn’t published yet/i },
    ]

    for (const { path, heading } of routes) {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: heading })).toBeVisible()
      await expect(page.getByRole('link', { name: /Back to Host Year/i })).toBeVisible()
      await expect(page.getByRole('link', { name: /Tournament History/i })).toBeVisible()
      await expect(page.locator('main')).not.toContainText(/Clear filters|recompute job|Pool score coverage|Assign teams/i)

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1)
    }

    expect(pageErrors).toEqual([])
    expect(consoleErrors).toEqual([])
    await context.close()
  })

  for (const mode of ['schedule_ready', 'tournament_live', 'tournament_recap'] as SiteModeName[]) {
    test(`inner pages keep CLS < 0.1 with an active delayed alert banner in ${mode} mode`, async ({ browser }) => {
      const routes = ['/schedule', '/standings', '/teams', '/info']

      for (const path of routes) {
        const context = await browser.newContext({ viewport: MOBILE_VIEWPORT, serviceWorkers: 'block' })
        const page = await context.newPage()
        const { pageErrors, consoleErrors } = attachErrorCollectors(page)

        await page.addInitScript(() => {
          const w = window as Window & { __cls?: number; __clsEntries?: Array<{ value: number; sources: string[] }> }
          w.__cls = 0
          w.__clsEntries = []
          try {
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                const shift = entry as PerformanceEntry & {
                  hadRecentInput?: boolean
                  value?: number
                  sources?: Array<{ node?: Element | null }>
                }
                if (!shift.hadRecentInput && typeof shift.value === 'number') {
                  w.__cls = (w.__cls || 0) + shift.value
                  w.__clsEntries?.push({
                    value: shift.value,
                    sources: (shift.sources || []).map((s) => {
                      const n = s.node
                      return n ? `${String(n.nodeName || '').toLowerCase()}.${String((n as Element).className || '').trim()}` : 'null'
                    }),
                  })
                }
              }
            }).observe({ type: 'layout-shift', buffered: true })
          } catch {
            // Layout shift API unsupported
          }
        })

        await mockApiForMode(page, mode, 250)
        const modePayload = buildHomePayload(mode)
        const alertList = modePayload.alerts.length > 0
          ? modePayload.alerts
          : [{
              id: 'alert-recap',
              tournamentId: '2027',
              severity: 'warning',
              title: 'Schedule advisory',
              message: 'Check the latest venue update.',
              active: true,
              startsAt: null,
              expiresAt: null,
            }]
        await page.route('**/api/v1/public/site-mode*', async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 250))
          await route.fulfill({
            status: 200,
            headers: { 'access-control-allow-origin': '*' },
            json: { siteMode: modePayload.siteMode, alerts: alertList },
          })
        })

        await page.goto(path, { waitUntil: 'domcontentloaded' })
        await expect(page.locator('h1').first()).toBeVisible()
        if (mode === 'tournament_recap') {
          await expect(page.locator('.tournament-alert-banner')).toHaveCount(0)
        } else {
          await expect(page.locator('.tournament-alert-banner').first()).toBeVisible()
        }
        await page.waitForTimeout(200)

        const metrics = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          cls: (window as Window & { __cls?: number }).__cls ?? 0,
          entries: (window as Window & { __clsEntries?: unknown[] }).__clsEntries ?? [],
        }))

        expect(metrics.overflow, `horizontal overflow on ${path} (${mode})`).toBeLessThanOrEqual(1)
        expect(metrics.cls, `CLS on ${path} (${mode}) (${JSON.stringify(metrics.entries)})`).toBeLessThan(0.1)
        expect(pageErrors, `page errors on ${path} (${mode})`).toEqual([])
        expect(consoleErrors, `console errors on ${path} (${mode})`).toEqual([])
        await context.close()
      }
    })
  }
})
