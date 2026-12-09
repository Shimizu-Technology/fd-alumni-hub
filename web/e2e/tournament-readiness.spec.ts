import { expect, test, type Page } from '@playwright/test'
import { build } from 'vite'
import { offlineSiteMode } from '../src/lib/siteMode'
import type { Game, ScheduleImportRow, Tournament } from '../src/lib/types'

const ORIGIN = 'http://tournament.fd.test'
const DATE = '2027-07-03'
const MOBILE_VIEWPORT = { width: 390, height: 844 }

const baseTournament: Tournament = {
  id: '1',
  name: '2027 FD Alumni Basketball Tournament',
  year: 2027,
  startDate: '2027-07-03',
  endDate: '2027-07-24',
  status: 'live',
}

const adminUser = {
  id: '1',
  fullName: 'Test Organizer',
  firstName: 'Test',
  lastName: 'Organizer',
  email: 'organizer@example.test',
  active: true,
  role: 'admin',
  isAdmin: true,
  isSuperAdmin: true,
  isStaff: true,
  isScorekeeper: true,
}

const maroonDivision = {
  id: 'div-maroon',
  tournamentId: '1',
  name: 'Maroon',
  slug: 'maroon',
  countsForStandings: true,
  active: true,
  position: 1,
}

function makeTeam(id: string, displayName: string) {
  return {
    id,
    divisionId: maroonDivision.id,
    displayName,
    division: 'Maroon',
    classYearLabel: displayName,
    classCohorts: [],
  }
}

let assets: Map<string, { contentType: string; body: string }>
let html: string

test.use({ serviceWorkers: 'block' })

test.beforeAll(async () => {
  const result = await build({
    configFile: false,
    envFile: false,
    publicDir: false,
    logLevel: 'silent',
    define: {
      'import.meta.env.VITE_CLERK_PUBLISHABLE_KEY': JSON.stringify('pk_test_browser_fixture'),
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(`${ORIGIN}/api/v1`),
    },
    plugins: [{
      name: 'tournament-readiness-clerk-fixture',
      enforce: 'pre',
      resolveId: (id) => id === '@clerk/clerk-react' ? '\0clerk-fixture' : undefined,
      load: (id) => id === '\0clerk-fixture' ? `
        const auth = { isLoaded: true, isSignedIn: true, getToken: async () => 'fixture' }
        const user = { user: { id: 'fixture' } }
        export const useAuth = () => auth
        export const useUser = () => user
        export const ClerkProvider = ({ children }) => children
        export const SignInButton = ClerkProvider
        export const SignOutButton = ClerkProvider
      ` : undefined,
    }],
    build: { write: false, rollupOptions: { input: 'src/main.tsx' } },
  })
  if (!('output' in result)) throw new Error('Tournament readiness fixture build did not return its assets.')
  assets = new Map()
  const tags: string[] = []
  for (const file of result.output) {
    const path = `/${file.fileName}`
    if (file.type === 'chunk') {
      assets.set(path, { body: file.code, contentType: 'text/javascript' })
      if (file.isEntry) tags.push(`<script type="module" src="${path}"></script>`)
    } else if (typeof file.source === 'string' && path.endsWith('.css')) {
      assets.set(path, { body: file.source, contentType: 'text/css' })
      tags.push(`<link rel="stylesheet" href="${path}">`)
    }
  }
  html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${tags.join('')}<div id="root"></div></html>`
})

function attachErrorCollectors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return errors
}

test('1. Schedule import -> publish -> public schedule renders imported matchup', async ({ page }) => {
  const errors = attachErrorCollectors(page)
  let schedulePublished = false
  let committedGames: Game[] = []
  let mode: 'fundraising' | 'schedule_ready' = 'fundraising'

  const buildSiteMode = () => ({
    ...offlineSiteMode,
    mode,
    tournament: baseTournament,
    schedulePublished,
    sections: {
      ...offlineSiteMode.sections,
      schedule: schedulePublished,
      teams: schedulePublished,
    },
  })

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== ORIGIN) return route.abort()
    if (url.pathname === '/health') return route.fulfill({ json: { status: 'ok' } })

    if (url.pathname.startsWith('/api/v1/')) {
      const resource = url.pathname.slice('/api/v1'.length)
      const method = route.request().method()

      if (resource === '/me') return route.fulfill({ json: { user: adminUser } })
      if (resource === '/public/site-mode') return route.fulfill({ json: { siteMode: buildSiteMode(), alerts: [] } })
      if (resource === '/admin/tournaments') return route.fulfill({ json: { tournaments: [baseTournament] } })
      if (resource === '/admin/divisions') return route.fulfill({ json: { divisions: [maroonDivision], allDivisions: [maroonDivision] } })

      if (resource === '/admin/tournaments/1/schedule-import/preview' && method === 'POST') {
        const previewRows: ScheduleImportRow[] = [
          {
            rowIndex: 2,
            action: 'create',
            matchedGameId: null,
            gameNumber: 'G1',
            bracketCode: 'G1',
            bracketRound: null,
            bracketSlot: null,
            phase: 'pool',
            startTime: `${DATE}T18:00:00+10:00`,
            awayTeam: 'Class of 2016',
            awayTeamId: null,
            homeTeam: 'Class of 2017',
            homeTeamId: null,
            division: 'Maroon',
            divisionId: maroonDivision.id,
            venue: 'The Jungle',
            notes: null,
            status: null,
            homeScore: null,
            awayScore: null,
            errors: [],
            warnings: [],
          },
        ]
        return route.fulfill({
          json: {
            tournamentId: '1',
            detectedFormat: 'csv',
            summary: {
              totalRows: 1,
              createCount: 1,
              updateCount: 0,
              unchangedCount: 0,
              errorCount: 0,
              newTeamsCount: 2,
              unmatchedExistingCount: 0,
              skippedLinesCount: 0,
            },
            newTeams: [
              { displayName: 'Class of 2016', division: 'Maroon', inferredClassKeys: ['16'] },
              { displayName: 'Class of 2017', division: 'Maroon', inferredClassKeys: ['17'] },
            ],
            rows: previewRows,
            unmatchedExistingGames: [],
            skippedLines: [],
          },
        })
      }

      if (resource === '/admin/tournaments/1/schedule-import/commit' && method === 'POST') {
        committedGames = [
          {
            id: '101',
            tournamentId: '1',
            homeTeamId: 't-17',
            awayTeamId: 't-16',
            homeTeam: makeTeam('t-17', 'Class of 2017'),
            awayTeam: makeTeam('t-16', 'Class of 2016'),
            status: 'scheduled',
            startTime: `${DATE}T18:00:00+10:00`,
            venue: 'The Jungle',
            homeScore: null,
            awayScore: null,
            streamUrl: null,
            ticketUrl: null,
            notes: null,
            division: 'Maroon',
            phase: 'pool',
            gameNumber: 'G1',
            bracketCode: 'G1',
            lockVersion: 1,
          },
        ]
        return route.fulfill({
          json: {
            tournamentId: '1',
            createdTeams: 2,
            createdGames: 1,
            updatedGames: 0,
            unchangedGames: 0,
            standingsStatus: 'updated',
            recompute: { teams: 2, games: 1 },
          },
        })
      }

      if (resource === '/admin/site-mode' && method === 'GET') {
        return route.fulfill({
          json: {
            current: {
              id: 'pub-1',
              versionNumber: 1,
              mode,
              tournamentId: '1',
              hostCampaignId: null,
              sectionOverrides: {},
              recapHeadline: null,
              recapSummary: null,
              handoffBannerEnabled: false,
              publishedAt: '2027-06-25T08:00:00Z',
              publishedByName: 'Test Organizer',
              restoredFromId: null,
            },
            siteMode: buildSiteMode(),
            tournaments: [{ ...baseTournament, gameCount: committedGames.length, schedulePublished }],
            campaigns: [],
            actions: ['publish', 'restore'],
            history: [],
            readiness: offlineSiteMode.readiness,
            suggestedMode: 'schedule_ready',
          },
        })
      }

      if (resource === '/admin/site-mode/preview' && method === 'POST') {
        const body = route.request().postDataJSON() as { mode: 'fundraising' | 'schedule_ready'; publishSchedule?: boolean }
        return route.fulfill({
          json: {
            previewSiteMode: {
              ...buildSiteMode(),
              mode: body.mode,
              schedulePublished: Boolean(body.publishSchedule || schedulePublished),
              isPreview: true,
              sections: {
                ...offlineSiteMode.sections,
                schedule: body.mode === 'schedule_ready' && Boolean(body.publishSchedule || schedulePublished),
              },
            },
            changes: { appearing: body.publishSchedule ? ['schedule'] : [], disappearing: [] },
            warnings: [],
          },
        })
      }

      if (resource === '/admin/site-mode/publish' && method === 'POST') {
        const body = route.request().postDataJSON() as { mode: 'fundraising' | 'schedule_ready'; publishSchedule?: boolean }
        mode = body.mode
        if (body.publishSchedule) schedulePublished = true
        return route.fulfill({ status: 201, json: { siteMode: buildSiteMode() } })
      }

      if (resource === '/public/schedule') {
        return route.fulfill({
          json: schedulePublished
            ? {
                tournament: baseTournament,
                games: committedGames,
                teams: [makeTeam('t-16', 'Class of 2016'), makeTeam('t-17', 'Class of 2017')],
                divisions: ['Maroon'],
                phases: ['pool'],
              }
            : { tournament: null, games: [], teams: [], divisions: [], phases: [] },
        })
      }

      return route.fulfill({ status: 404, json: { error: `Unhandled mock ${resource}` } })
    }

    const asset = assets.get(url.pathname)
    if (asset) return route.fulfill(asset)
    if (route.request().resourceType() !== 'document') return route.fulfill({ status: 204 })
    return route.fulfill({ body: html, contentType: 'text/html' })
  })

  // Step 1: Import schedule CSV
  await page.goto(`${ORIGIN}/admin/import`)
  await expect(page.getByRole('heading', { name: 'Schedule & roster importer' })).toBeVisible()
  await page.getByLabel('Schedule CSV or pasted FDMSAA PDF text').fill(
    'game_number,date,time,away_team,home_team,division,phase,venue\nG1,2027-07-03,18:00,Class of 2016,Class of 2017,Maroon,pool,The Jungle',
  )
  await page.getByRole('button', { name: 'Preview schedule import' }).click()
  await expect(page.getByRole('table', { name: 'Schedule import preview rows' })).toBeVisible()
  await expect(page.getByText('Class of 2016 at Class of 2017')).toBeVisible()
  await page.getByRole('button', { name: 'Commit 1 games' }).click()
  await expect(page.getByText('Schedule import committed.')).toBeVisible()

  // Step 2: Publish schedule via Site Mode
  await page.goto(`${ORIGIN}/admin/site-mode`)
  await expect(page.getByRole('heading', { name: 'Site Mode' })).toBeVisible()
  await page.getByRole('button', { name: /Schedule Ready/ }).click()
  await page.getByLabel('Publish schedule with this update').check()
  const publishBtn = page.getByRole('button', { name: 'Publish change' })
  await expect(publishBtn).toBeEnabled()
  await publishBtn.click()
  await expect(page.locator('.admin-live-banner')).toContainText('Schedule Ready')

  // Step 3: Verify imported matchup renders publicly on /schedule
  await page.goto(`${ORIGIN}/schedule`)
  await expect(page.getByRole('link', { name: 'Class of 2016' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Class of 2017' })).toBeVisible()
  expect(errors).toEqual([])
})

test('2. Scorekeeper sorting, single status control, offline queue sync, and 409 conflict at 390x844', async ({ browser }) => {
  const context = await browser.newContext({ viewport: MOBILE_VIEWPORT, serviceWorkers: 'block' })
  const page = await context.newPage()
  const errors = attachErrorCollectors(page)

  let gamesState: Game[] = [
    {
      id: '201',
      tournamentId: '1',
      homeTeamId: 't-1',
      awayTeamId: 't-2',
      homeTeam: makeTeam('t-1', 'Final Home'),
      awayTeam: makeTeam('t-2', 'Final Away'),
      status: 'final',
      resultOutcome: 'regulation',
      startTime: `${DATE}T17:00:00+10:00`,
      venue: 'The Jungle',
      homeScore: 68,
      awayScore: 62,
      streamUrl: null,
      ticketUrl: null,
      notes: null,
      division: 'Maroon',
      gameNumber: 'P1',
      bracketCode: null,
      lockVersion: 2,
    },
    {
      id: '202',
      tournamentId: '1',
      homeTeamId: 't-3',
      awayTeamId: 't-4',
      homeTeam: makeTeam('t-3', 'Scheduled Home'),
      awayTeam: makeTeam('t-4', 'Scheduled Away'),
      status: 'scheduled',
      startTime: `${DATE}T18:30:00+10:00`,
      venue: 'The Jungle',
      homeScore: null,
      awayScore: null,
      streamUrl: null,
      ticketUrl: null,
      notes: null,
      division: 'Maroon',
      gameNumber: 'P2',
      bracketCode: null,
      lockVersion: 1,
    },
    {
      id: '203',
      tournamentId: '1',
      homeTeamId: 't-5',
      awayTeamId: 't-6',
      homeTeam: makeTeam('t-5', 'Live Home'),
      awayTeam: makeTeam('t-6', 'Live Away'),
      status: 'live',
      startTime: `${DATE}T20:00:00+10:00`,
      venue: 'The Jungle',
      homeScore: 44,
      awayScore: 40,
      streamUrl: null,
      ticketUrl: null,
      notes: null,
      division: 'Maroon',
      gameNumber: 'P3',
      bracketCode: null,
      lockVersion: 1,
    },
  ]

  let triggerConflictOn202 = true
  const siteMode = { ...offlineSiteMode, mode: 'tournament_live' as const, tournament: baseTournament, schedulePublished: true }

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== ORIGIN) return route.abort()
    if (url.pathname === '/health') return route.fulfill({ json: { status: 'ok' } })

    if (url.pathname.startsWith('/api/v1/')) {
      const resource = url.pathname.slice('/api/v1'.length)
      const method = route.request().method()

      if (resource === '/me') return route.fulfill({ json: { user: adminUser } })
      if (resource === '/public/site-mode') return route.fulfill({ json: { siteMode, alerts: [] } })
      if (resource === '/admin/tournaments') return route.fulfill({ json: { tournaments: [baseTournament] } })
      if (resource === '/admin/score-correction-requests') return route.fulfill({ json: { correctionRequests: [] } })
      if (resource === '/admin/games') {
        return route.fulfill({
          json: {
            games: gamesState,
            requestedDate: DATE,
            nextScheduledDate: null,
            availableDates: [DATE],
            pendingCorrectionCount: 0,
          },
        })
      }

      if (resource === '/admin/games/batch-results' && method === 'POST') {
        const body = route.request().postDataJSON() as { results: Array<{ gameId: string; homeScore: number | null; awayScore: number | null; status: Game['status']; resultOutcome?: Game['resultOutcome'] }> }
        const results = body.results.map((entry) => {
          const target = gamesState.find((g) => g.id === entry.gameId)!
          const updated: Game = {
            ...target,
            homeScore: entry.homeScore,
            awayScore: entry.awayScore,
            status: entry.status,
            resultOutcome: entry.resultOutcome ?? undefined,
            lockVersion: (target.lockVersion ?? 1) + 1,
            scoreUpdatedAt: new Date().toISOString(),
          }
          gamesState = gamesState.map((g) => (g.id === updated.id ? updated : g))
          return { gameId: updated.id, ok: true, status: 200, game: updated }
        })
        return route.fulfill({ json: { results, standingsStatus: 'updated' } })
      }

      const scoreMatch = resource.match(/^\/admin\/games\/(\d+)\/score$/)
      if (scoreMatch && method === 'PATCH') {
        const gameId = scoreMatch[1]
        const payload = route.request().postDataJSON() as { homeScore: number | null; awayScore: number | null; status: Game['status']; resultOutcome?: Game['resultOutcome'] }
        const target = gamesState.find((g) => g.id === gameId)!

        if (gameId === '202' && triggerConflictOn202) {
          triggerConflictOn202 = false
          const serverGame: Game = {
            ...target,
            status: 'final',
            resultOutcome: 'regulation',
            homeScore: 60,
            awayScore: 55,
            lockVersion: 5,
            scoreUpdatedAt: new Date().toISOString(),
          }
          gamesState = gamesState.map((g) => (g.id === '202' ? serverGame : g))
          return route.fulfill({
            status: 409,
            json: { error: 'This game was updated by another operator.', currentGame: serverGame },
          })
        }

        const updated: Game = {
          ...target,
          homeScore: payload.homeScore,
          awayScore: payload.awayScore,
          status: payload.status,
          resultOutcome: payload.resultOutcome ?? undefined,
          lockVersion: (target.lockVersion ?? 1) + 1,
          scoreUpdatedAt: new Date().toISOString(),
        }
        gamesState = gamesState.map((g) => (g.id === updated.id ? updated : g))
        return route.fulfill({ json: { game: updated, standingsStatus: 'updated' } })
      }

      return route.fulfill({ status: 404, json: { error: `Unhandled mock ${resource}` } })
    }

    const asset = assets.get(url.pathname)
    if (asset) return route.fulfill(asset)
    if (route.request().resourceType() !== 'document') return route.fulfill({ status: 204 })
    return route.fulfill({ body: html, contentType: 'text/html' })
  })

  await page.goto(`${ORIGIN}/admin/scorekeeper?tournamentId=1&date=${DATE}`)
  const cards = page.locator('article.scorekeeper-card')
  await expect(cards).toHaveCount(3)

  // Verify live first, unscored active next, final last
  const labels = await cards.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  expect(labels).toEqual([
    'Live Away at Live Home',
    'Scheduled Away at Scheduled Home',
    'Final Away at Final Home',
  ])

  // Verify zero horizontal overflow and mobile comfort on 390px phone
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBe(0)

  const liveCard = cards.nth(0)
  await expect(liveCard.getByRole('checkbox', { name: 'Final' })).toHaveCount(0)
  const statusSelect = liveCard.getByLabel('Game status')
  const metrics = await statusSelect.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    fontSize: parseFloat(getComputedStyle(el).fontSize),
  }))
  expect(metrics.height).toBeGreaterThanOrEqual(44)
  expect(metrics.fontSize).toBeGreaterThanOrEqual(16)

  // Simulate offline save on Live card
  await context.setOffline(true)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    window.dispatchEvent(new Event('offline'))
  })

  await liveCard.getByRole('textbox', { name: /^Home score/ }).fill('72')
  await liveCard.getByRole('textbox', { name: /^Away score/ }).fill('66')
  await statusSelect.selectOption('final')
  await expect(liveCard.getByLabel('Result type')).toHaveValue('regulation')
  await liveCard.getByRole('button', { name: 'Save result' }).click()
  await expect(liveCard.getByText('Saved on this device · waiting to sync')).toBeVisible()

  // Restore connectivity and verify queued score auto-syncs and publishes
  await context.setOffline(false)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
    window.dispatchEvent(new Event('online'))
  })
  await expect(page.getByText('1 result published.')).toBeVisible()

  // Verify 409 conflict resolution on the Scheduled game card
  const scheduledCard = page.getByRole('article', { name: 'Scheduled Away at Scheduled Home' })
  await scheduledCard.getByRole('textbox', { name: /^Home score/ }).fill('58')
  await scheduledCard.getByRole('textbox', { name: /^Away score/ }).fill('50')
  await scheduledCard.getByLabel('Game status').selectOption('final')
  await scheduledCard.getByRole('button', { name: 'Save result' }).click()

  await expect(scheduledCard.getByText('Server saved score')).toBeVisible()
  await expect(scheduledCard.getByText('60 – 55 · final')).toBeVisible()
  await expect(scheduledCard.getByText('Your proposed score')).toBeVisible()
  await expect(scheduledCard.getByText('58 – 50 · final')).toBeVisible()

  await scheduledCard.getByLabel('Correction reason').fill('Confirmed with official table')
  await scheduledCard.getByRole('button', { name: 'Submit correction against latest version' }).click()
  await expect(scheduledCard.getByText('Saved and published')).toBeVisible()

  expect(errors.filter((e) => !e.includes('409') && !e.includes('Failed to load resource'))).toEqual([])
  await context.close()
})

test('3. Bracket advancement flow + Today page per-row scores without pending chips at 390x844', async ({ browser }) => {
  const context = await browser.newContext({ viewport: MOBILE_VIEWPORT, serviceWorkers: 'block' })
  const page = await context.newPage()
  const errors = attachErrorCollectors(page)

  const team16 = makeTeam('t-16', 'Class of 2016')
  const team17 = makeTeam('t-17', 'Class of 2017')
  const team18 = makeTeam('t-18', 'Class of 2018')

  let semifinal: Game = {
    id: '301',
    tournamentId: '1',
    homeTeamId: team16.id,
    awayTeamId: team17.id,
    homeTeam: team16,
    awayTeam: team17,
    status: 'live',
    phase: 'playoff',
    bracketRound: 'semifinal',
    bracketSlot: 1,
    bracketCode: 'MSF1',
    nextGameId: '302',
    startTime: `${DATE}T18:00:00+10:00`,
    venue: 'The Jungle',
    homeScore: 64,
    awayScore: 60,
    streamUrl: null,
    ticketUrl: null,
    notes: null,
    division: 'Maroon',
    gameNumber: 'MSF1',
    lockVersion: 1,
  }

  let championship: Game = {
    id: '302',
    tournamentId: '1',
    homeTeamId: team18.id,
    awayTeamId: 't-tbd',
    homeTeam: team18,
    awayTeam: makeTeam('t-tbd', 'TBD'),
    status: 'scheduled',
    phase: 'playoff',
    bracketRound: 'final',
    bracketSlot: 1,
    bracketCode: 'MF1',
    placeholder: true,
    startTime: `${DATE}T20:00:00+10:00`,
    venue: 'The Jungle',
    homeScore: null,
    awayScore: null,
    streamUrl: null,
    ticketUrl: null,
    notes: null,
    division: 'Maroon',
    gameNumber: 'MF1',
    lockVersion: 1,
  }

  const siteMode = {
    ...offlineSiteMode,
    mode: 'tournament_live' as const,
    tournament: baseTournament,
    schedulePublished: true,
    sections: {
      ...offlineSiteMode.sections,
      tonight: true,
      schedule: true,
      bracket: true,
    },
  }

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== ORIGIN) return route.abort()
    if (url.pathname === '/health') return route.fulfill({ json: { status: 'ok' } })

    if (url.pathname.startsWith('/api/v1/')) {
      const resource = url.pathname.slice('/api/v1'.length)
      const method = route.request().method()

      if (resource === '/me') return route.fulfill({ json: { user: adminUser } })
      if (resource === '/public/site-mode') return route.fulfill({ json: { siteMode, alerts: [] } })
      if (resource === '/admin/tournaments') return route.fulfill({ json: { tournaments: [baseTournament] } })
      if (resource === '/admin/score-correction-requests') return route.fulfill({ json: { correctionRequests: [] } })
      if (resource === '/admin/games') {
        return route.fulfill({
          json: {
            games: [semifinal, championship],
            requestedDate: DATE,
            nextScheduledDate: null,
            availableDates: [DATE],
            pendingCorrectionCount: 0,
          },
        })
      }

      if (resource === '/admin/games/301/score' && method === 'PATCH') {
        semifinal = {
          ...semifinal,
          status: 'final',
          resultOutcome: 'regulation',
          homeScore: 74,
          awayScore: 68,
          lockVersion: 2,
          scoreUpdatedAt: new Date().toISOString(),
        }
        championship = {
          ...championship,
          awayTeamId: team16.id,
          awayTeam: team16,
          placeholder: false,
          bracketNeedsReview: true,
          bracketExceptionNote: 'Confirm Class of 2016 advancement into Championship.',
        }
        return route.fulfill({
          json: {
            game: semifinal,
            standingsStatus: 'updated',
            bracketAdvancement: {
              advanced: true,
              needsReview: true,
              nextGameId: championship.id,
              affectedNextGame: championship,
            },
          },
        })
      }

      if (resource === '/admin/games/302/resolve-bracket-review' && method === 'PATCH') {
        championship = { ...championship, bracketNeedsReview: false, bracketExceptionNote: null }
        return route.fulfill({ json: { game: championship } })
      }

      if (resource === '/public/bracket') {
        return route.fulfill({
          json: {
            tournament: baseTournament,
            divisions: [
              {
                division: maroonDivision,
                rounds: [
                  { round: 'semifinal', label: 'Semifinals', games: [semifinal] },
                  { round: 'final', label: 'Championship', games: [championship] },
                ],
              },
            ],
          },
        })
      }

      if (resource === '/public/today') {
        return route.fulfill({
          json: {
            tournament: baseTournament,
            date: DATE,
            scheduledDates: [DATE],
            requestedDate: DATE,
            resolvedDate: DATE,
            nextScheduledDate: null,
            isRestDay: false,
            games: [semifinal],
            linkedCampaignEvents: [],
            sponsors: [],
            lastUpdatedAt: new Date().toISOString(),
            alerts: [],
            gameDayNote: null,
            updates: [],
            predictionPolls: [],
          },
        })
      }

      return route.fulfill({ status: 404, json: { error: `Unhandled mock ${resource}` } })
    }

    const asset = assets.get(url.pathname)
    if (asset) return route.fulfill(asset)
    if (route.request().resourceType() !== 'document') return route.fulfill({ status: 204 })
    return route.fulfill({ body: html, contentType: 'text/html' })
  })

  // Step 1: Enter final playoff result in scorekeeper and resolve bracket review
  await page.goto(`${ORIGIN}/admin/scorekeeper?tournamentId=1&date=${DATE}`)
  const semiCard = page.getByRole('article', { name: 'Class of 2017 at Class of 2016' })
  await semiCard.getByRole('textbox', { name: /^Home score/ }).fill('74')
  await semiCard.getByRole('textbox', { name: /^Away score/ }).fill('68')
  await semiCard.getByLabel('Game status').selectOption('final')
  await semiCard.getByRole('button', { name: 'Save result' }).click()

  await expect(semiCard.getByText(/Bracket needs review/)).toBeVisible()
  await semiCard.getByRole('button', { name: 'Mark bracket review resolved' }).click()
  await expect(semiCard.getByText(/Bracket needs review/)).toHaveCount(0)

  // Step 2: Public /bracket displays advanced winner in Championship round
  await page.goto(`${ORIGIN}/bracket`)
  await expect(page.getByRole('heading', { name: 'Playoff bracket' })).toBeVisible()
  await page.getByRole('button', { name: /Championship/ }).click()
  await expect(page.getByRole('link', { name: 'Class of 2016' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Class of 2018' })).toBeVisible()

  // Step 3: Public /today at 390x844 renders per-row scores without pending chips and 0px overflow
  await page.goto(`${ORIGIN}/today?date=${DATE}`)
  await expect(page.getByRole('heading', { name: 'Tip-offs & Live Scores' })).toBeVisible()

  const rows = page.locator('.today-scoreboard-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('Class of 2017')
  await expect(rows.nth(0)).toContainText('68')
  await expect(rows.nth(1)).toContainText('Class of 2016')
  await expect(rows.nth(1)).toContainText('74')
  await expect(rows.nth(1)).toHaveClass(/today-scoreboard-row--winner/)

  await expect(page.locator('.today-score-strip')).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText('68 – 74')
  await expect(page.locator('main')).not.toContainText(/Tickets pending/i)
  await expect(page.locator('main')).not.toContainText(/Stream pending/i)

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBe(0)
  expect(errors).toEqual([])
  await context.close()
})
