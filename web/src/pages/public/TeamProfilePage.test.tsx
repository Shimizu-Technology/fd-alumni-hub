import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import type { Game } from '../../lib/types'
import { TeamProfilePage } from './TeamProfilePage'

const game = (id: string, home: string, away: string, homeScore: number | null, awayScore: number | null, more: Partial<Game> = {}) => ({
  id, homeTeamId: home, awayTeamId: away, homeTeam: { id: home, displayName: home }, awayTeam: { id: away, displayName: away },
  homeScore, awayScore, status: homeScore === null ? 'scheduled' : 'final', phase: 'pool', division: 'Gold', startTime: '2025-06-28T18:00:00+10:00', ...more,
}) as Game

function show(games: Game[], standing: { wins: number; losses: number }, division = 'Gold') {
  vi.spyOn(api, 'publicTeam').mockResolvedValue({
    team: { id: '1996', displayName: 'Class 96/97', division, classCohorts: [], rosterEntries: [] },
    tournament: { id: '22', year: 2025 }, standing, games, articles: [], titleRecords: [],
  } as never)
  render(<MemoryRouter initialEntries={['/teams/70']}><Routes><Route path="/teams/:teamId" element={<TeamProfilePage />} /></Routes></MemoryRouter>)
}

const loss = game('1', '1996', '2006', 52, 56)
const win = game('2', '84', '1996', 37, 66)

it('shows a pool record only when it matches the games on the page', async () => {
  show([loss, win], { wins: 1, losses: 1 })
  expect(await screen.findByText('Gold division. 1 win, 1 loss in pool play')).toBeInTheDocument()
})

it('leaves the record out when the standings skipped a game or a score is missing', async () => {
  show([loss, win], { wins: 0, losses: 1 })
  expect(await screen.findByText('Gold division')).toBeInTheDocument()
  expect(screen.queryByText(/in pool play/)).toBeNull()
})

it('says so when a team played its pool games in another division', async () => {
  show([loss, game('3', '1996', '88', null, null, { phase: 'playoff', division: 'Platinum' })], { wins: 0, losses: 0 }, 'Platinum')
  expect(await screen.findByText('Gold pool play, Platinum playoffs')).toBeInTheDocument()
})
