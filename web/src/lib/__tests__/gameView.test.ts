import { expect, it } from 'vitest'
import { isPlaceholderTeam, teamName, withoutFilledSlots } from '../gameView'
import type { Game } from '../types'

it.each([
  ['Class of 2016/17', '2016/17', false],
  ['12 Pack', '12 Pack', false],
  ['TBD', 'To be decided', true],
  ['WMP4', 'Winner, Maroon game 4', true],
  ['Winner MQF2', 'Winner, Maroon quarterfinal 2', true],
  ['Loser of GSF1', 'Loser, Gold semifinal 1', true],
  ['Winner Game 12', 'Winner, Game 12', true],
])('reads %s as %s', (displayName, words, waiting) => {
  expect(teamName({ displayName })).toBe(words)
  expect(isPlaceholderTeam({ displayName })).toBe(waiting)
})

it('counts a final once when its empty bracket slot is still on file', () => {
  const game = (id: string, home: string, away: string, more: Partial<Game> = {}) => ({
    id, homeTeam: { displayName: home }, awayTeam: { displayName: away }, homeScore: null, awayScore: null,
    status: 'scheduled', phase: 'playoff', division: 'Maroon', bracketRound: null, startTime: '2025-07-18T20:20:00+10:00', ...more,
  }) as Game
  const final = game('160', '02/04', '2013', { homeScore: 50, awayScore: 44, status: 'final', bracketRound: 'final', startTime: '2025-07-18T00:00:00+10:00' })
  const slot = game('154', 'WMP14', 'WMP15')
  const kept = (games: Game[]) => withoutFilledSlots(games).map((item) => item.id)
  expect(kept([slot, final])).toEqual(['160'])
  expect(kept([slot])).toEqual(['154'])
  expect(kept([game('1', 'WGP3', 'WGP4', { division: 'Gold' }), final])).toEqual(['1', '160'])
  expect(kept([game('2', 'WMP11', 'WMP12', { startTime: '2025-07-16T18:30:00+10:00' }), final])).toEqual(['2', '160'])
})
