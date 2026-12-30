import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import type { PublicTicketsResponse } from '../../lib/types'
import { campaign, hostYear, tournament } from '../../test/fundraiserFixtures'
import { inSeason } from '../../test/season'
import { TicketsPage } from './TicketsPage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const item = (id: string, title: string, over: object = {}) => ({
  id, title, shortDescription: null, startsAt: null, endsAt: null, dateLabel: 'Spring 2027', venueName: null, kind: 'fundraiser', status: 'planned',
  ticketState: null, minAllInPriceCents: null, ticketTypes: [], availabilityLabel: null, buyUrl: null, ctaLabel: null, stale: false, ...over,
})
const doorInfo = { venue: 'The Jungle', doorsOpenNote: 'Doors at five.', paymentNote: 'Passes are sold online.', reentryNote: 'Keep your ticket.', tournamentYear: 2027 }

function open(over: object) {
  vi.spyOn(api, 'publicHostYear').mockResolvedValue(hostYear)
  inSeason()
  vi.spyOn(api, 'publicTickets').mockResolvedValue({
    tournament, campaign, hafapass: { available: true, stale: false, fetchedAt: null },
    passes: [], gameNights: [], otherEvents: [], doorInfo, fundraiserEvents: [], ...over,
  } as unknown as PublicTicketsResponse)
  render(<MemoryRouter><TicketsPage /></MemoryRouter>)
}

it('says nothing is on sale, skips the door rules, and lists what is next', async () => {
  open({ fundraiserEvents: [
    item('1', 'Two Pints — Antigu Brewery', { status: 'completed' }), item('2', 'Merch drop'), item('3', 'Memorial 5K'),
    item('4', 'Golf', { kind: 'golf', buyUrl: 'https://golf.example.com', ctaLabel: 'Preview Golf Site' }), item('5', 'Food plates'),
  ] })
  expect(await screen.findByRole('heading', { name: 'Game tickets aren’t listed yet' })).toBeInTheDocument()
  expect(screen.queryByText('Passes are sold online.')).toBeNull()
  expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Merch drop', 'Memorial 5K', 'Golf'])
  // The golf site is on the golf event's own page, which knows whether the campaign is open.
  expect(screen.getAllByRole('link', { name: 'Event details' })).toHaveLength(3)
  expect(document.querySelector('a[href^="https://golf.example.com"]')).toBeNull()
})

it('brings the door rules back once there is a ticket to buy', async () => {
  open({ passes: [{ id: 'p', slug: 'p', title: 'Season pass', shortDescription: null, startsAt: null, endsAt: null, venueName: null, isPass: true, ticketState: 'on_sale', minAllInPriceCents: 1000, buyUrl: 'https://hafapass.example.com', stale: false }], fundraiserEvents: [item('2', 'Merch drop')] })
  expect(await screen.findByRole('link', { name: 'Get a pass' })).toBeInTheDocument()
  expect(screen.getByText('Passes are sold online.')).toBeInTheDocument()
  expect(screen.queryByText('Merch drop')).toBeNull()
})
