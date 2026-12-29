import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import type { BracketDivisionGroup, Game } from '../../lib/types'
import { BracketPage, inBracketOrder, named } from './BracketPage'

const team = (id: string, displayName: string) => ({ id, displayName, division: 'Maroon', classYearLabel: displayName, classCohorts: [] })
const game: Game = {
  id: 'q1', tournamentId: '1', homeTeamId: '1', awayTeamId: '2', startTime: '2090-07-12T09:00:00Z',
  homeTeam: team('1', 'Class of 2017'), awayTeam: team('2', 'WMP4'),
  status: 'scheduled', homeScore: null, awayScore: null, streamUrl: null, ticketUrl: null, notes: null,
  bracketCode: 'MQF1', division: 'Maroon', venue: null,
}
const final: Game = { ...game, id: 'f1', bracketCode: 'MF', awayTeam: team('2', 'Class of 2013'), status: 'final', homeScore: 58, awayScore: 56 }
const division = (name: string, position: number, rounds: BracketDivisionGroup['rounds']): BracketDivisionGroup => ({
  division: { id: String(position), name, slug: name.toLowerCase(), position }, rounds,
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('shows each round by name, with plain words for a team not decided yet', async () => {
  vi.spyOn(api, 'publicBracket').mockResolvedValue({ tournament: null, divisions: [
    division('Maroon', 1, [{ round: 'quarterfinal', label: 'Quarterfinals', games: [game] }, { round: 'final', label: 'Championship', games: [{ ...game, id: 'f0' }] }]),
    division('Gold', 2, [{ round: 'final', label: 'Championship', games: [final] }]),
  ] })
  render(<MemoryRouter><BracketPage /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Quarterfinals' })).toBeInTheDocument()
  expect(screen.getAllByText('Winner, Maroon game 4').length).toBeGreaterThan(0)
  expect(screen.queryByText('MQF1')).toBeNull()
  expect(screen.getByText(/Lose and you’re out/)).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Gold' }))
  expect(screen.queryByRole('heading', { name: 'Quarterfinals' })).toBeNull()
  const bracket = within(screen.getByRole('region', { name: 'Gold bracket' }))
  expect(bracket.getByText('58')).toBeInTheDocument()
  expect(bracket.getByText('(winner)')).toBeInTheDocument()
})

it('stops saying winners move on once every title is decided', async () => {
  vi.spyOn(api, 'publicBracket').mockResolvedValue({ tournament: null, divisions: [division('Maroon', 1, [{ round: 'final', label: 'Championship', games: [final] }])] })
  render(<MemoryRouter><BracketPage /></MemoryRouter>)
  expect(await screen.findByText('The titles are settled.')).toBeInTheDocument()
  expect(screen.queryByText(/Lose and you’re out/)).toBeNull()
})

it('follows the organizers’ links between games, and guesses nothing without them', () => {
  const quarter = (id: string, away: string, home: string, links: Partial<Game> = {}): Game => ({ ...game, id, awayTeam: team(`${id}a`, away), homeTeam: team(`${id}h`, home), ...links })
  const open: Game = { ...game, id: 's1', homeTeam: undefined, awayTeam: undefined }
  const top = quarter('q1', '2024', '2021', { nextGameId: 's1', nextGameSlot: 'away' })
  const bottom = quarter('q2', '2006', '2016', { nextGameId: 's1', nextGameSlot: 'home' })

  const [first] = inBracketOrder([{ round: 'quarterfinal', label: 'Quarterfinals', games: [bottom, top] }, { round: 'semifinal', label: 'Semifinals', games: [open] }])
  expect(first.games.map(({ id }) => id)).toEqual(['q1', 'q2'])
  expect(named(open, [bottom, top])).toMatchObject({ awayTeam: { displayName: 'Winner of 2024 and 2021' }, homeTeam: { displayName: 'Winner of 2006 and 2016' } })

  const unlinked = named(open, [quarter('q1', '2024', '2021'), quarter('q2', '2006', '2016')])
  expect(unlinked.homeTeam).toBeUndefined()
  expect(unlinked.awayTeam).toBeUndefined()
})
