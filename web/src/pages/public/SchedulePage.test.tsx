import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import type { Game } from '../../lib/types'
import { SchedulePage } from './SchedulePage'

const team = (id: string, displayName: string) => ({ id, tournamentId: '1', displayName, division: 'Maroon', classYearLabel: displayName, classCohorts: [] })
const game = (id: string, day: string, away: string): Game => ({
  id, tournamentId: '1', homeTeamId: 'h', awayTeamId: id, startTime: `${day}T19:00:00+10:00`,
  homeTeam: team('h', 'Class of 2017'), awayTeam: team(id, `Class of ${away}`), venue: 'The Jungle',
  status: 'scheduled', homeScore: null, awayScore: null, streamUrl: null, ticketUrl: null, notes: null, bracketCode: null, division: 'Maroon',
})
const games = [game('1', '2027-06-25', '2001'), game('2', '2027-06-26', '2002'), game('3', '2027-06-28', '2003')]
const tournament = { id: '1', year: 2027, name: 'FD Alumni', startDate: '2027-06-25', endDate: '2027-07-16', status: 'live' as const }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(api, 'publicSchedule').mockImplementation(async (params) => ({
    tournament, games: params?.teamId ? games.filter((entry) => entry.awayTeamId === params.teamId || params.teamId === 'h') : games,
    teams: [team('h', 'Class of 2017')], divisions: ['Maroon'], phases: ['pool'],
  }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})
const open = () => render(<MemoryRouter><SchedulePage /></MemoryRouter>)

it('opens on today’s games when there are any', async () => {
  vi.setSystemTime(new Date('2027-06-26T12:00:00+10:00'))
  open()
  expect(await screen.findByRole('link', { name: '2002' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: '2001' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Saturday, June 26' })).toHaveTextContent('Today')
})

it('opens on the next game day, or the last one once it’s all over', async () => {
  vi.setSystemTime(new Date('2027-06-27T12:00:00+10:00'))
  open()
  expect(await screen.findByRole('link', { name: '2003' })).toBeInTheDocument()
  cleanup()
  vi.setSystemTime(new Date('2027-07-20T12:00:00+10:00'))
  open()
  expect(await screen.findByRole('link', { name: '2003' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: '2001' })).toBeNull()
})

it('shows every day on request, and every day a filter matches', async () => {
  vi.setSystemTime(new Date('2027-06-01T12:00:00+10:00'))
  open()
  expect(await screen.findByRole('link', { name: '2001' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: '2003' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Every day' }))
  expect(screen.getByRole('link', { name: '2003' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Friday, June 25' }))
  fireEvent.change(screen.getByLabelText('Team'), { target: { value: 'h' } })
  expect(await screen.findByRole('link', { name: '2003' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '2001' })).toBeInTheDocument()
})
