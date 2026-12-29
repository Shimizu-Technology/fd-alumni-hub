import { expect, it } from 'vitest'
import { isPlaceholderTeam, teamName } from '../gameView'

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
