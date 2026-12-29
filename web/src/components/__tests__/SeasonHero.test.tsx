import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { SeasonHero } from '../SeasonHero'
import { offlineSiteMode } from '../../lib/siteMode'
import { hostYear, tournament } from '../../test/fundraiserFixtures'

afterEach(() => {
  cleanup()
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
