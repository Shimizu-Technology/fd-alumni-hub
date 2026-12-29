import { describe, expect, it } from 'vitest'
import { dateLabelEnd, fundraiserOver, planLapsed, tournamentPhase } from '../season'

const guam = (value: string) => Date.parse(`${value}+10:00`)
const planned = (dateLabel: string, status: 'planned' | 'open' = 'planned') => ({ status, startsAt: null, endsAt: null, dateLabel })

describe('tournamentPhase', () => {
  const tournament = { startDate: '2027-06-25', endDate: '2027-07-16' }

  it('turns over at midnight in Guam', () => {
    expect(tournamentPhase(tournament, guam('2027-06-24T23:59:59'))).toBe('before')
    expect(tournamentPhase(tournament, guam('2027-06-25T00:00:00'))).toBe('during')
    expect(tournamentPhase(tournament, guam('2027-07-16T23:59:59'))).toBe('during')
    expect(tournamentPhase(tournament, guam('2027-07-17T00:00:00'))).toBe('after')
  })

  it('says nothing without dates', () => {
    expect(tournamentPhase(null)).toBeNull()
    expect(tournamentPhase({ startDate: null, endDate: null } as never)).toBeNull()
  })
})

describe('fundraiserOver', () => {
  it('drops a month-only plan once the month is over', () => {
    const drop = planned('December 2026 · Design & Drop TBA')
    expect(fundraiserOver(drop, guam('2026-12-31T23:59:59'))).toBe(false)
    expect(fundraiserOver(drop, guam('2027-01-01T00:00:00'))).toBe(true)
  })

  it('never calls an undated plan finished: its month went by, nothing more', () => {
    const drop = planned('December 2026 · Design & Drop TBA')
    expect(planLapsed(drop, guam('2026-12-31T23:59:59'))).toBe(false)
    expect(planLapsed(drop, guam('2027-01-03T12:00:00'))).toBe(true)
    expect(planLapsed({ ...drop, startsAt: '2026-12-20T18:00:00+10:00' }, guam('2027-01-03T12:00:00'))).toBe(false)
    expect(planLapsed({ ...drop, status: 'completed' }, guam('2027-01-03T12:00:00'))).toBe(false)
  })

  it('reads targets, seasons and ranges by their last part', () => {
    expect(dateLabelEnd('Target: Spring 2027 (Date TBA)')).toBe(guam('2027-07-01T00:00:00'))
    expect(dateLabelEnd('Winter – Spring 2027')).toBe(guam('2027-07-01T00:00:00'))
    expect(dateLabelEnd('Target May 2027')).toBe(guam('2027-06-01T00:00:00'))
    expect(dateLabelEnd('Date to be announced')).toBeNull()
  })

  it('trusts organizers over a date label, and a real date over both', () => {
    expect(fundraiserOver(planned('December 2026', 'open'), guam('2027-02-01T00:00:00'))).toBe(false)
    expect(fundraiserOver({ ...planned('Target: Spring 2027'), status: 'cancelled' }, 0)).toBe(true)
    const night = { status: 'open' as const, startsAt: '2026-11-20T18:00:00+10:00', endsAt: null, dateLabel: null }
    expect(fundraiserOver(night, guam('2026-11-20T23:00:00'))).toBe(false)
    expect(fundraiserOver(night, guam('2026-11-21T00:00:00'))).toBe(true)
  })
})
