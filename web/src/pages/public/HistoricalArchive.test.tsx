import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { staticChampionsForYear, staticTitleCounts } from '../../lib/staticChampions'
import type { Article, Game, MediaAsset, Tournament } from '../../lib/types'
import { GalleryPage } from './GalleryPage'
import { HistoryDetailPage } from './HistoryDetailPage'
import { HistoryPage } from './HistoryPage'

const season: Tournament = {
  id: '26', name: 'FD Alumni Basketball Tournament', year: 2026,
  startDate: '2026-07-03', endDate: '2026-07-30', status: 'completed',
  hostClassLabel: 'Class of 2016', theme: 'Summer of Sixteen', editionNumber: 43,
}
const video: MediaAsset = {
  id: '33', tournamentId: '26', gameId: null, title: 'Gold Championship Broadcast', source: 'Acdavate',
  imageUrl: null, articleUrl: null, caption: null, tags: null, tagList: [], takenAt: null,
  mediaType: 'video', videoProvider: 'youtube', externalVideoId: 'gExNQKCX60E', divisionSlug: 'gold',
}
const photo: MediaAsset = {
  id: '34', tournamentId: '26', gameId: null, title: 'Opening Night Photo', source: 'GSPN',
  imageUrl: 'https://example.com/opening.jpg', articleUrl: null, caption: null, tags: null, tagList: [], takenAt: null,
}
const article: Article = {
  id: '15', tournamentId: '26', gameId: null, title: 'Maroon finals recap', source: 'GSPN',
  url: 'https://example.com/recap', publishedAt: null, imageUrl: null, excerpt: null, kind: 'championship', photoCount: 18,
}
const game: Game = {
  id: '55', tournamentId: '26', homeTeamId: '1', awayTeamId: '2',
  startTime: '2026-07-30T00:00:00+10:00', dateOnly: true, venue: null, status: 'final',
  homeScore: 61, awayScore: 49, streamUrl: null, ticketUrl: null, notes: null, division: 'Maroon', bracketCode: null,
  topPerformers: ['Noah Tenorio 19 points'],
}
const champions = staticChampionsForYear(2026).map((record) => ({
  ...record,
  highlightVideoId: record.bracket === 'gold' ? video.id : null,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function openArchive(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/history/:year" element={<HistoryDetailPage />} />
        <Route path="/gallery" element={<GalleryPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

function mockYearArchive() {
  vi.spyOn(api, 'publicSchedule').mockResolvedValue({ tournament: season, games: [game], teams: [], divisions: [], phases: [] })
  vi.spyOn(api, 'publicStandings').mockResolvedValue({ tournament: season, standings: [], divisions: [], scoreCoverage: { scoredGames: 0, totalGames: 0, percent: 0 } })
  vi.spyOn(api, 'publicArticles').mockResolvedValue({ tournament: season, articles: [article] })
  vi.spyOn(api, 'publicMedia').mockResolvedValue({ tournament: season, mediaAssets: [video, photo] })
  vi.spyOn(api, 'publicSponsors').mockResolvedValue({ tournament: season, sponsors: [] })
}

it('lists each year’s champions with a link to that year', async () => {
  vi.spyOn(api, 'publicChampions').mockResolvedValue({ championRecords: champions, titleCounts: staticTitleCounts(), entryTitleCounts: [] })
  openArchive('/history')

  const gold = await screen.findByRole('link', { name: /2026\s*Gold/ })
  expect(gold).toHaveAttribute('href', '/history/2026')
  expect(screen.getByRole('link', { name: /2026\s*Platinum/ })).toHaveTextContent('41–20')
  expect(screen.getByText(/A shared title counts for each class on the team/)).toHaveTextContent('Gold and Platinum titles count too. On record, Gold titles start in 2018 and Platinum in 2026.')
  expect(screen.getByRole('link', { name: 'Class of 2006, 8 titles' })).toHaveAttribute('href', '/classes/06')

  // The class finder has its own decades, so pick the one in the year list.
  const decades = screen.getAllByRole('button', { name: '1990s' })
  fireEvent.click(decades[0])
  // 1990 has no result on file, so the list says so instead of skipping it.
  expect(screen.getByText('Not on record')).toBeInTheDocument()
})

it('shows hosts, theme, scorers, stories and video in the year archive', async () => {
  mockYearArchive()
  vi.spyOn(api, 'publicChampions').mockResolvedValue({ championRecords: champions, titleCounts: [], entryTitleCounts: [] })
  openArchive('/history/2026')

  expect(await screen.findByText(/Hosted by the Class of 2016, “Summer of Sixteen”\./)).toBeInTheDocument()
  expect(screen.getByText('Noah Tenorio 19 points')).toBeInTheDocument()
  expect(screen.getByText('Maroon finals recap')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Watch highlights' })).toHaveAttribute('href', '#archive-video-33')
  expect(screen.getByRole('button', { name: /play gold championship broadcast/i })).toBeInTheDocument()
  expect(screen.getByText(/Luis Cruz/)).toBeInTheDocument()
})

it('shows a past year’s dates only when its games are on file', async () => {
  mockYearArchive()
  vi.spyOn(api, 'publicSchedule').mockResolvedValue({ tournament: season, games: [], teams: [], divisions: [], phases: [] })
  vi.spyOn(api, 'publicChampions').mockResolvedValue({ championRecords: champions, titleCounts: [], entryTitleCounts: [] })
  openArchive('/history/2026')

  expect(await screen.findByText('Hosted by the Class of 2016, “Summer of Sixteen”.')).toBeInTheDocument()
})

it('never says a year is empty when it only failed to load', async () => {
  for (const call of ['publicSchedule', 'publicStandings', 'publicArticles', 'publicMedia', 'publicSponsors', 'publicChampions'] as const) vi.spyOn(api, call).mockRejectedValue(new Error('Offline'))
  openArchive('/history/2026')

  expect(await screen.findByText(/Some of this page didn’t load/)).toBeInTheDocument()
  expect(screen.queryByText(/are on file yet/)).toBeNull()
})

it('keeps the saved champions when the server is down', async () => {
  mockYearArchive()
  vi.spyOn(api, 'publicChampions').mockRejectedValue(new Error('Offline'))
  openArchive('/history')

  expect(await screen.findByText(/You’re seeing the saved list/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: /2024.*2016\/17/ }))
  expect(await screen.findByText(/didn’t load: champions/)).toBeInTheDocument()
  expect(screen.getByText(/Leon Shimizu/)).toBeInTheDocument()
  expect(screen.getByText('Gold champions')).toBeInTheDocument()
})

it('switches the gallery between photos and videos', async () => {
  const request = vi.spyOn(api, 'publicMedia').mockResolvedValue({ tournament: null, mediaAssets: [video, photo] })
  openArchive('/gallery')

  expect(await screen.findByRole('button', { name: /Open photo 1, Opening Night/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /play gold/i })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Videos' }))
  expect(screen.getByRole('button', { name: /play gold championship broadcast/i })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Open photo/ })).toBeNull()
  expect(screen.getByRole('button', { name: 'Videos' })).toHaveAttribute('aria-pressed', 'true')
  expect(request).toHaveBeenCalledTimes(1)
})
