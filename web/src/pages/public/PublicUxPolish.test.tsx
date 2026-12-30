import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { publicSourceLabel } from '../../lib/history'
import { offlineSiteMode } from '../../lib/siteMode'
import { inSeason } from '../../test/season'
import * as siteModeContext from '../../contexts/SiteModeContext'
import * as backendHook from '../../hooks/useBackendAvailability'
import { ClassProfilePage } from './ClassProfilePage'
import { GalleryPage } from './GalleryPage'
import { HistoryDetailPage } from './HistoryDetailPage'
import { NewsPage } from './NewsPage'
import { HostYearPage } from './HostYearPage'
import { SponsorsPage } from './SponsorsPage'
import { TicketsPage } from './TicketsPage'
import type { HostYearResponse, MediaAsset, PublicTicketFundraiserItem, TournamentChampion } from '../../lib/types'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('publicSourceLabel', () => {
  it('strips internal WhatsApp confirmation notes and falls back cleanly', () => {
    expect(publicSourceLabel('GSPN / WhatsApp confirmation')).toBe('GSPN')
    expect(publicSourceLabel('WhatsApp confirmation')).toBe('FDAA archive')
    expect(publicSourceLabel('PostGuam')).toBe('PostGuam')
    expect(publicSourceLabel(null)).toBe('')
  })
})

describe('HostYearPage', () => {
  const baseHostYear: HostYearResponse = {
    campaign: {
      id: '1',
      slug: 'co2017-host-year',
      title: 'Class of 2017 Host Year',
      tagline: 'Road to 2027',
      description: 'Official campaign.',
      status: 'active',
      featured: true,
      countdownTargetAt: '2027-06-25T08:00:00Z',
      countdownLabel: 'Tip-off',
      heroImageUrl: null,
      donationUrl: null,
      donationInstructions: null,
      golfUrl: 'https://fd-golf.shimizu-technology.com',
      tournament: { id: '1', name: 'FD Alumni', year: 2027, startDate: '2027-06-25', endDate: '2027-07-16', status: 'upcoming' },
      hostClass: { id: '1', key: '17', routeKey: '17', graduationYear: 2017, displayName: 'Class of 2017', shortLabel: "'17" },
      meter: { enabled: true, goalCents: 3000000, raisedCents: 620500, percent: 20.7, goalReached: false, updatedAt: '2026-11-24T00:00:00Z' },
    },
    events: [
      {
        id: '10',
        title: 'Two Pints, One Purpose',
        kind: 'fundraiser',
        status: 'completed',
        startsAt: '2026-11-20T08:00:00Z',
        endsAt: null,
        dateLabel: 'Nov 20',
        venue: 'Antigu Brewery',
        description: 'Kickoff fundraiser.',
        imageUrl: 'https://cdn.example.com/flyer.jpg',
        recapNotes: 'Great turnout.',
        recapHighlights: null,
        raisedDisplay: '$6,205+ net raised',
        recapPhotos: [{ url: 'https://cdn.example.com/recap-only.jpg', caption: 'Crowd' }],
        externalUrl: null,
        ctaLabel: null,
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
        title: 'Duplicate flyer post',
        body: 'Recap text.',
        imageUrl: 'https://cdn.example.com/flyer.jpg',
        pinned: true,
        publishedAt: '2026-11-21T00:00:00Z',
        authorName: 'Board',
      },
      {
        id: 'p2',
        title: 'Distinct recap photo post',
        body: 'Crowd photo.',
        imageUrl: 'https://cdn.example.com/recap-only.jpg',
        pinned: false,
        publishedAt: '2026-11-22T00:00:00Z',
        authorName: 'Board',
      },
    ],
    hafapass: { available: false, stale: false, fetchedAt: null, allTicketsUrl: null, events: [] },
  }

  const open = async (data: HostYearResponse) => {
    inSeason(data.campaign.tournament)
    vi.spyOn(api, 'publicHostYear').mockResolvedValue(data)
    render(<MemoryRouter><HostYearPage /></MemoryRouter>)
    await screen.findByRole('heading', { level: 1, name: /Class of 2017/ })
  }

  it('splits what is coming from what is done, and keeps every update', async () => {
    await open({ ...baseHostYear, events: [...baseHostYear.events, { ...baseHostYear.events[0], id: '11', title: 'Golf 2090', status: 'planned', startsAt: null, dateLabel: 'Target May 2090', raisedDisplay: null, recapPhotos: [] }] })
    const coming = screen.getByRole('heading', { name: 'Coming up' }).closest('section')!
    const earlier = screen.getByRole('heading', { name: 'Earlier fundraisers' }).closest('section')!
    expect(coming).toHaveTextContent('Golf 2090')
    expect(coming).not.toHaveTextContent('Two Pints')
    expect(earlier).toHaveTextContent('$6,205+ net raised')
    expect(screen.getByRole('heading', { name: 'Duplicate flyer post' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Give online' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Golf tournament site' })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/fd-golf\.shimizu-technology\.com\/?$/))
  })

  it('says so plainly when nothing is scheduled', async () => {
    await open(baseHostYear)
    expect(screen.getByText(/Nothing is scheduled right now/)).toBeInTheDocument()
  })
})

describe('Public UX polish pages', () => {
  const openGiving = (donationUrl: string | null) => {
    const actual = { siteMode: { ...offlineSiteMode, sections: { ...offlineSiteMode.sections, fundraisers: true }, hostCampaign: { status: 'active', donationUrl } as never } }
    vi.spyOn(siteModeContext, 'useSiteMode').mockReturnValue(actual as never)
  }

  it('doesn’t ask for sponsors while giving is paused', async () => {
    openGiving(null)
    vi.spyOn(api, 'publicSponsors').mockResolvedValue({ tournament: null, sponsors: [] })
    render(<MemoryRouter><SponsorsPage /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Sponsoring isn’t open right now' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the fundraisers' })).toHaveAttribute('href', '/host-year')
    expect(screen.queryByText(/Put your business|Talk to anyone|packages/i)).toBeNull()
    expect(screen.queryByRole('list', { name: 'Sponsor levels' })).toBeNull()
  })

  it('doesn’t send people to fundraisers once the tournament is over', async () => {
    openGiving(null)
    const now = siteModeContext.useSiteMode()
    vi.mocked(siteModeContext.useSiteMode).mockReturnValue({ ...now, siteMode: { ...now.siteMode, mode: 'tournament_recap' } })
    vi.spyOn(api, 'publicSponsors').mockResolvedValue({ tournament: null, sponsors: [] })
    render(<MemoryRouter><SponsorsPage /></MemoryRouter>)
    expect(await screen.findByText('This page will say so when it opens.')).toBeInTheDocument()
    expect(screen.queryByText(/fundraiser/i)).toBeNull()
  })

  it('doesn’t ask for sponsors, or say it’s closed, when it can’t check', async () => {
    openGiving('https://give.example.com')
    vi.mocked(siteModeContext.useSiteMode).mockReturnValue({ ...siteModeContext.useSiteMode(), siteModeStale: true })
    vi.spyOn(api, 'publicSponsors').mockResolvedValue({ tournament: null, sponsors: [] })
    render(<MemoryRouter><SponsorsPage /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'We couldn’t check if sponsoring is open' })).toBeInTheDocument()
    expect(screen.queryByText(/Put your business|Talk to anyone|isn’t open/i)).toBeNull()
  })

  it('uses generic tournament and host-class wording when sponsorship metadata is absent', async () => {
    openGiving('https://give.example.com')
    vi.spyOn(api, 'publicSponsors').mockResolvedValue({ tournament: null, sponsors: [] })
    render(<MemoryRouter><SponsorsPage /></MemoryRouter>)
    expect(await screen.findByText('Talk to anyone in the host class. Packages are being finalized, so ask what each level costs and includes.')).toBeInTheDocument()
    expect(screen.getByText('Put your business behind the tournament.')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Sponsor levels' })).getAllByRole('listitem').length).toBeGreaterThan(3)
    expect(screen.queryByText(/\$\d/)).toBeNull()
  })

  it('uses the published tournament year and host class in the sponsor invitation', async () => {
    openGiving('https://give.example.com')
    vi.spyOn(api, 'publicSponsors').mockResolvedValue({
      tournament: {
        id: '2030', name: 'FD Alumni', year: 2030, startDate: '2030-06-20',
        endDate: '2030-07-12', status: 'upcoming', hostClassLabel: 'Class of 2020',
      },
      sponsors: [],
    })
    render(<MemoryRouter><SponsorsPage /></MemoryRouter>)
    expect(await screen.findByText(/The 2030 packages are being finalized/)).toHaveTextContent('Talk to anyone in the Class of 2020.')
  })

  it('keeps schedule graphics apart from the photos in GalleryPage', async () => {
    const assets: MediaAsset[] = [
      { id: '1', tournamentId: '1', gameId: null, title: '2027 tournament', source: 'FDAA', mediaType: 'photo', imageUrl: 'https://cdn.example.com/2027_schedule.png', articleUrl: null, caption: null, takenAt: null, tags: null, tagList: [] },
      { id: '2', tournamentId: '1', gameId: null, title: 'Maroon Championship Dunk', source: 'GSPN', mediaType: 'photo', imageUrl: 'https://cdn.example.com/dunk.jpg', articleUrl: null, caption: null, takenAt: null, tags: null, tagList: [] },
    ]
    vi.spyOn(api, 'publicMedia').mockResolvedValue({
      tournament: null,
      mediaAssets: assets,
    })
    render(<MemoryRouter><GalleryPage /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: 'Open photo 1, Maroon Championship Dunk' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /2027 tournament/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Flyers' }))
    expect(screen.getByRole('button', { name: 'Open flyer 1, 2027 tournament' })).toBeInTheDocument()
  })

  it('uses tournament year on TicketsPage and skips internal detail links for HåfaPass-only hp- items', async () => {
    vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
      status: 'available', isUnavailable: false, isChecking: false,
      retry: vi.fn(async () => {}), reportUnavailable: vi.fn(), reportAvailable: vi.fn(),
    })
    vi.spyOn(api, 'publicSiteMode').mockResolvedValue({ siteMode: { ...offlineSiteMode, tournament: { id: '2026', name: 'FD Alumni', year: 2090, startDate: '2090-06-20', endDate: '2090-07-12', status: 'upcoming' } }, alerts: [] })
    vi.spyOn(api, 'publicHostYear').mockResolvedValue({ campaign: { tournament: { id: '2026' } } } as never)
    vi.spyOn(api, 'publicTickets').mockResolvedValue({
      tournament: { id: '2026', name: 'FD Alumni', year: 2090, startDate: '2090-06-20', endDate: '2090-07-12', status: 'upcoming' },
      campaign: { slug: 'alumni-host-year', title: 'Alumni Host Year', allTicketsUrl: null },
      hafapass: { available: false, stale: false, fetchedAt: null },
      passes: [],
      gameNights: [],
      otherEvents: [],
      fundraiserEvents: [
        { id: '10', title: 'Past Night', kind: 'fundraiser', status: 'completed', startsAt: null, endsAt: null, dateLabel: 'Nov 1', venueName: 'Antigu', shortDescription: null, ticketState: null, minAllInPriceCents: null, ticketTypes: [], availabilityLabel: null, stale: false, buyUrl: null, ctaLabel: null },
        { id: 'hp-99', title: 'Hafapass Snapshot Event', kind: 'fundraiser', status: 'open', startsAt: null, endsAt: null, dateLabel: 'Dec 1', venueName: 'Phoenix Center', shortDescription: null, ticketState: 'on_sale', minAllInPriceCents: 2000, ticketTypes: [], availabilityLabel: 'On sale', stale: false, buyUrl: 'https://hafapass.com/e/99', ctaLabel: 'Buy tickets' },
      ] satisfies PublicTicketFundraiserItem[],
      doorInfo: { venue: 'Phoenix Center', doorsOpenNote: '', paymentNote: '', reentryNote: '', tournamentYear: 2090 },
    })
    render(
      <MemoryRouter initialEntries={['/tickets']}>
        <siteModeContext.SiteModeProvider>
          <TicketsPage />
        </siteModeContext.SiteModeProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: '2090 tickets' })).toBeInTheDocument()
    // Only what someone can still buy is on the ticket page. Finished nights live on the host-year page.
    const cards = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(cards).toEqual(['Hafapass Snapshot Event'])
    expect(await screen.findByRole('link', { name: 'Buy tickets' })).toHaveAttribute('href', 'https://hafapass.com/e/99')
    expect(screen.queryByRole('link', { name: /Event details/i })).not.toBeInTheDocument()
  })

  it('loads available archive years on NewsPage and fetches selected year articles', async () => {
    const spy = vi.spyOn(api, 'publicArticles')
      .mockResolvedValueOnce({
        tournament: null,
        availableYears: [2026, 2025],
        articles: [{ id: 'a1', tournamentId: '1', tournamentYear: 2026, gameId: null, title: '2026 Title Game', source: 'GSPN', url: 'https://example.com/2026', publishedAt: '2026-07-10T00:00:00Z', imageUrl: null, excerpt: null }],
      })
      .mockResolvedValueOnce({
        tournament: null,
        availableYears: [2026, 2025],
        articles: [{ id: 'a2', tournamentId: '2', tournamentYear: 2025, gameId: null, title: '2025 Recap', source: 'GSPN', url: 'https://example.com/2025', publishedAt: '2025-07-10T00:00:00Z', imageUrl: null, excerpt: null }],
      })
    render(<MemoryRouter><NewsPage /></MemoryRouter>)
    expect(await screen.findByText('2026 Title Game')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Year'), { target: { value: '2025' } })
    expect(await screen.findByText('2025 Recap')).toBeInTheDocument()
    expect(spy).toHaveBeenLastCalledWith({ year: 2025, limit: 200 })
  })

  it('collapses unscored schedule slots only for completed tournament archives on HistoryDetailPage', async () => {
    const champion: TournamentChampion = {
      id: 'c1',
      tournamentId: 't1',
      year: 2026,
      editionLabel: '2026 Maroon',
      label: '2026 Maroon',
      bracket: 'maroon',
      championLabel: 'Class of 2016',
      championKey: '16',
      championComponents: ['16'],
      creditedClasses: [],
      runnerUpLabel: null,
      runnerUpKey: null,
      score: '70-65',
      source: 'GSPN / WhatsApp confirmation',
      sourceUrl: null,
      notes: null,
      status: 'completed',
      primary: true,
      position: 1,
    }
    vi.spyOn(api, 'publicChampions').mockResolvedValue({ championRecords: [champion], titleCounts: [], entryTitleCounts: [] })
    vi.spyOn(api, 'publicSchedule').mockResolvedValue({
      tournament: { id: 't1', name: 'FD Alumni', year: 2026, startDate: '2026-06-20', endDate: '2026-07-12', status: 'completed' },
      games: [
        { id: 'g1', tournamentId: 't1', homeTeamId: '1', awayTeamId: '2', startTime: '2026-07-12T08:00:00Z', venue: 'Phoenix Center', status: 'final', phase: 'playoff', bracketCode: null, homeScore: 70, awayScore: 65, streamUrl: null, ticketUrl: null, notes: null, division: 'Maroon' },
        { id: 'g2', tournamentId: 't1', homeTeamId: '1', awayTeamId: '2', startTime: '2026-06-25T08:00:00Z', venue: 'Phoenix Center', status: 'scheduled', phase: 'pool', bracketCode: null, homeScore: null, awayScore: null, streamUrl: null, ticketUrl: null, notes: null, division: 'Maroon' },
        { id: 'g3', tournamentId: 't1', homeTeamId: '1', awayTeamId: '2', startTime: '2026-07-11T08:00:00Z', venue: 'Phoenix Center', status: 'final', officialWinnerTeamId: '1', phase: 'playoff', bracketCode: null, homeScore: null, awayScore: null, streamUrl: null, ticketUrl: null, notes: null, division: 'Gold' },
      ],
      teams: [], divisions: [], phases: [],
    })
    vi.spyOn(api, 'publicStandings').mockResolvedValue({ tournament: null, standings: [], divisions: [], scoreCoverage: { scoredGames: 1, totalGames: 3, percent: 50 } })
    vi.spyOn(api, 'publicArticles').mockResolvedValue({ tournament: null, articles: [] })
    vi.spyOn(api, 'publicMedia').mockResolvedValue({ tournament: null, mediaAssets: [] })
    vi.spyOn(api, 'publicSponsors').mockResolvedValue({ tournament: null, sponsors: [] })

    render(
      <MemoryRouter initialEntries={['/history/2026']}>
        <Routes><Route path="/history/:year" element={<HistoryDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('1 of 3 games has a score on record. 1 more lists only the winner.')).toBeInTheDocument()
    expect(screen.queryByText(/WhatsApp confirmation/i)).not.toBeInTheDocument()
  })

  it('lists a class’s title once on ClassProfilePage', async () => {
    const title: TournamentChampion = {
      id: 'c1',
      tournamentId: 't24',
      year: 2024,
      editionLabel: '2024 Maroon',
      label: '2024 Maroon',
      bracket: 'maroon',
      championLabel: 'Class of 2017',
      championKey: '17',
      championComponents: ['17'],
      creditedClasses: [],
      runnerUpLabel: 'Class of 2013',
      runnerUpKey: '13',
      score: null,
      source: 'GSPN / WhatsApp confirmation',
      sourceUrl: null,
      notes: null,
      status: 'completed',
      primary: true,
      position: 1,
    }
    vi.spyOn(api, 'publicClass').mockResolvedValue({
      classProfile: { classKey: '17', routeKey: '17', displayName: 'Class of 2017', titleCount: 1, titleYears: [2024], teamCount: 0, latestTournamentYear: null, componentClasses: [] },
      titleRecords: [title],
      relatedTitleRecords: [title],
      teams: [], standings: [], games: [], articles: [],
    })
    render(
      <MemoryRouter initialEntries={['/classes/17']}>
        <Routes><Route path="/classes/:classKey" element={<ClassProfilePage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'Class of 2017' })).toBeInTheDocument()
    expect(screen.getAllByText(/^Won the title/)).toHaveLength(1)
    expect(screen.queryByText(/WhatsApp confirmation/i)).not.toBeInTheDocument()
  })
})
