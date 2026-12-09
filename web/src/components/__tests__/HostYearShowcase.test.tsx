import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { HostYearShowcase } from '../HostYearShowcase'
import { SeasonHero } from '../SeasonHero'
import { offlineSiteMode } from '../../lib/siteMode'
import { hostYear, tournament } from '../../test/fundraiserFixtures'

afterEach(() => {
  cleanup()
})

describe('HostYearShowcase tentative vs confirmed countdown dates', () => {
  it('renders a formatted date range without minute countdown when countdownLabel indicates tentative dates', () => {
    const { container } = render(
      <MemoryRouter>
        <HostYearShowcase
          data={{
            ...hostYear,
            campaign: {
              ...hostYear.campaign,
              countdownLabel: 'Tentative tournament dates',
              countdownTargetAt: '2090-07-01T18:00:00+10:00',
              tournament: {
                ...tournament,
                startDate: '2090-07-01',
                endDate: '2090-07-20',
              },
            },
          }}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Tentative tournament dates')).toBeInTheDocument()
    expect(screen.getByText('Jul 1–Jul 20, 2090')).toBeInTheDocument()
    expect(container.querySelector('.host-countdown-grid')).toBeNull()
    expect(screen.queryByText('Min')).not.toBeInTheDocument()
    expect(container.querySelectorAll('.eyebrow')).toHaveLength(0)
  })

  it('also treats target and TBD labels as tentative date windows', () => {
    const { container } = render(
      <MemoryRouter>
        <HostYearShowcase
          data={{
            ...hostYear,
            campaign: {
              ...hostYear.campaign,
              countdownLabel: 'Target window (TBD)',
              tournament: null,
              countdownTargetAt: '2090-07-01T18:00:00+10:00',
            },
          }}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Target window (TBD)')).toBeInTheDocument()
    expect(screen.getByText('Jul 1, 2090')).toBeInTheDocument()
    expect(container.querySelector('.host-countdown-grid')).toBeNull()
  })

  it('renders the Days / Hours / Min countdown when dates are confirmed even if the tournament name contains Basketball', () => {
    const { container } = render(
      <MemoryRouter>
        <HostYearShowcase
          data={{
            ...hostYear,
            campaign: {
              ...hostYear.campaign,
              countdownLabel: 'Countdown to tip-off',
              countdownTargetAt: '2090-07-01T18:00:00+10:00',
              tournament: {
                ...tournament,
                name: 'FD Alumni Basketball Tournament',
              },
            },
          }}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Countdown to tip-off')).toBeInTheDocument()
    expect(container.querySelector('.host-countdown-grid')).not.toBeNull()
    expect(screen.getByText('Days')).toBeInTheDocument()
    expect(screen.getByText('Hours')).toBeInTheDocument()
    expect(screen.getByText('Min')).toBeInTheDocument()
  })
})

describe('SeasonHero tentative vs confirmed dates and clean headings', () => {
  it('omits days-until-tip-off countdown when dates are tentative and keeps the formatted date window', () => {
    const { container } = render(
      <MemoryRouter>
        <SeasonHero
          siteMode={{
            ...offlineSiteMode,
            mode: 'schedule_ready',
            tournament,
            hostCampaign: {
              ...hostYear.campaign,
              countdownLabel: 'Tentative tip-off',
              nextEvent: null,
            },
            sections: {
              ...offlineSiteMode.sections,
              fundraisers: true,
              schedule: true,
            },
          }}
          tournament={tournament}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Jul 1–Jul 20, 2090')).toBeInTheDocument()
    expect(screen.queryByText(/until tip-off/i)).not.toBeInTheDocument()
    expect(container.querySelectorAll('.eyebrow')).toHaveLength(0)
  })

  it('shows the day countdown when dates are confirmed even for FD Alumni Basketball Tournament', () => {
    const basketballTournament = { ...tournament, name: 'FD Alumni Basketball Tournament' }
    render(
      <MemoryRouter>
        <SeasonHero
          siteMode={{
            ...offlineSiteMode,
            mode: 'schedule_ready',
            tournament: basketballTournament,
            hostCampaign: {
              ...hostYear.campaign,
              countdownLabel: 'Countdown to tip-off',
              nextEvent: null,
            },
            sections: {
              ...offlineSiteMode.sections,
              fundraisers: true,
              schedule: true,
            },
          }}
          tournament={basketballTournament}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText(/days until tip-off/i)).toBeInTheDocument()
  })
})
