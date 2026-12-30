import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import { CourtMeter } from '../CourtMeter'
import { MeterBand } from '../HostSections'
import { PayLinks } from '../PayLinks'
import { tournament } from '../../../test/fundraiserFixtures'

const meter = { enabled: true, goalCents: 3_000_000, raisedCents: 620_500, percent: 20.7, goalReached: false, updatedAt: '2026-11-24T00:00:00Z' } as const

afterEach(cleanup)

it('shows the API’s own figures and the day they were updated', () => {
  render(<CourtMeter meter={meter} />)
  const bar = screen.getByRole('progressbar', { name: 'Fundraising goal progress' })
  expect(bar).toHaveAttribute('aria-valuenow', '21')
  expect(bar).toHaveAttribute('aria-valuetext', 'Raised $6,205 of $30,000')
  expect(screen.getByText('$6,205')).toBeInTheDocument()
  expect(screen.getByText(/\$23,795 to go/)).toBeInTheDocument()
  expect(screen.getByText('Updated Nov 24, 2026')).toBeInTheDocument()
})

it.each([
  [{ raisedCents: 0, percent: 0 }, /Nothing painted yet/, '0'],
  [{ raisedCents: 4_000, percent: 0.1 }, /Less than 1% painted/, '0'],
  [{ raisedCents: 2_994_000, percent: 99.8 }, /99% painted/, '99'],
  [{ percent: Number.NaN }, /Nothing painted yet/, '0'],
  [{ raisedCents: 3_000_000, percent: 100, goalReached: true }, /The whole floor is painted/, '100'],
  [{ raisedCents: 3_600_000, percent: 100, goalReached: true }, /\$6,000 past the goal/, '100'],
])('reads right at %o', (change, words, now) => {
  render(<CourtMeter meter={{ ...meter, ...change }} />)
  expect(screen.getByText(words)).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', now)
})

it('leaves the court off the page when no goal is published', () => {
  const { container } = render(<MemoryRouter><MeterBand meter={{ enabled: false }} giving={null} /></MemoryRouter>)
  expect(container).toBeEmptyDOMElement()
})

const band = (props: Partial<Parameters<typeof MeterBand>[0]>) => render(<MemoryRouter><PayLinks check={{ selling: tournament, freshness: 'fresh' }}><MeterBand meter={meter} hostName="Class of 2017" fundraisersTo="/host-year" instructions="Sponsor or give today." giving={null} {...props} /></PayLinks></MemoryRouter>)

it('keeps the total but asks for nothing while there is no donation link', () => {
  band({ giving: { href: null, season: tournament, open: true } })
  expect(screen.getByRole('heading', { name: 'The floor so far.' })).toBeInTheDocument()
  expect(screen.getByText('$6,205')).toBeInTheDocument()
  expect(screen.getByText(/Online giving isn’t open right now/)).toBeInTheDocument()
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/host-year'])
  expect(screen.queryByText(/sponsor/i)).toBeNull()
})

it('asks again by itself once a donation link is published', () => {
  band({ giving: { href: 'https://give.example.com/fd', season: tournament, open: true } })
  expect(screen.getByRole('heading', { name: 'Help paint the floor.' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Give online/ })).toHaveAttribute('href', 'https://give.example.com/fd')
  expect(screen.getByRole('link', { name: 'Sponsor the tournament' })).toHaveAttribute('href', '/sponsors')
  expect(screen.getByText('Sponsor or give today.')).toBeInTheDocument()
})
