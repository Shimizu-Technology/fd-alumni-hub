import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { SeoManager } from '../../components/SeoManager'
import { api, ApiError } from '../../lib/api'
import { offlineSiteMode, type SiteModeName } from '../../lib/siteMode'
import { campaign, completedEvent, hafapass, tournament, upcomingEvent } from '../../test/fundraiserFixtures'
import { FundraiserDetailPage } from './FundraiserDetailPage'

const mode = vi.hoisted(() => ({ value: 'fundraising' as SiteModeName }))
vi.mock('../../contexts/SiteModeContext', () => ({
  useSiteMode: () => ({ siteMode: { ...offlineSiteMode, tournament, mode: mode.value }, siteModeResolved: true, siteModeAt: Date.now() }),
}))

afterEach(() => {
  vi.restoreAllMocks()
  mode.value = 'fundraising'
})

function open(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/fundraisers/:id" element={<FundraiserDetailPage />} />
    <Route path="/host-year/events/:id" element={<FundraiserDetailPage />} />
  </Routes></MemoryRouter>)
}

it('shows the full flyer and live purchase link on the alternate detail route', async () => {
  mode.value = 'schedule_ready'
  const load = vi.spyOn(api, 'publicFundraiser').mockResolvedValue({ event: upcomingEvent, campaign, hafapass })
  open('/host-year/events/20')
  expect(await screen.findByRole('heading', { name: 'Alumni dinner' })).toBeInTheDocument()
  await waitFor(() => expect(document.title).toBe('Alumni dinner | FD Alumni Basketball'))
  expect(load).toHaveBeenCalledWith('20')
  expect(screen.getByRole('img', { name: 'Flyer for Alumni dinner' })).toHaveAttribute('src', upcomingEvent.imageUrl)
  expect(screen.getByText('Tickets on sale')).toBeInTheDocument()
  expect(screen.getByText('Main hall')).toBeInTheDocument()
  expect(screen.getByText('Dinner with the host class.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Buy tickets' })).toHaveAttribute('href', 'https://example.com/tickets')
  expect(screen.getByRole('link', { name: 'All fundraisers' })).toHaveAttribute('href', `/host-year/${campaign.slug}`)
  expect(screen.queryByRole('heading', { name: 'How it went' })).toBeNull()
})

it('suppresses stale on_sale ticket badge while preserving cancelled warnings', async () => {
  vi.spyOn(api, 'publicFundraiser').mockResolvedValue({
    event: { ...upcomingEvent, hafapass: { ...upcomingEvent.hafapass!, stale: true, ticketState: 'on_sale' } },
    campaign,
    hafapass,
  })
  open('/fundraisers/20')
  expect(await screen.findByRole('heading', { name: 'Alumni dinner' })).toBeInTheDocument()
  expect(screen.queryByText('Tickets on sale')).toBeNull()
})

it('shows a completed recap and restores photo focus after keyboard and click navigation', async () => {
  // jsdom supports the closed dialog element. Supply browser open/close behavior for this unit test.
  const dialogPrototype = HTMLDialogElement.prototype
  const showModal = dialogPrototype.showModal
  const close = dialogPrototype.close
  if (!showModal) dialogPrototype.showModal = function () { this.setAttribute('open', ''); this.querySelector<HTMLElement>('[autofocus], button')?.focus() }
  if (!close) dialogPrototype.close = function () { this.removeAttribute('open') }

  try {
    vi.spyOn(api, 'publicFundraiser').mockResolvedValue({ event: completedEvent, campaign, hafapass })
    open('/fundraisers/21')
    expect(await screen.findByRole('heading', { name: 'How it went' })).toBeInTheDocument()
    expect(screen.getByText('Completed')).toBeInTheDocument()
    expect(screen.getByText('$4,200 raised')).toBeInTheDocument()
    expect(screen.getByText('Thank you for supporting the court.')).toBeInTheDocument()
    expect(screen.getByText('Alumni scrimmage.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Buy tickets' })).toBeNull()
    expect(screen.getByRole('link', { name: 'All fundraisers' })).toHaveAttribute('href', '/host-year/alumni-host-year')

    const thumbnail = screen.getByRole('button', { name: /Open picture 1/ })
    fireEvent.click(thumbnail)
    const dialog = screen.getByRole('dialog', { name: 'picture' })
    const modal = within(dialog)
    expect(modal.getByRole('button', { name: 'Close' })).toHaveFocus()
    expect(modal.getByText('The team')).toBeInTheDocument()
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
    expect(modal.getByText('First tip-off')).toBeInTheDocument()
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(modal.getByText('The team')).toBeInTheDocument()
    fireEvent.click(modal.getByRole('button', { name: 'Next' }))
    expect(modal.getByText('First tip-off')).toBeInTheDocument()
    fireEvent.click(modal.getByRole('button', { name: 'Previous' }))
    expect(modal.getByText('The team')).toBeInTheDocument()
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(thumbnail).toHaveFocus()
  } finally {
    if (!showModal) Reflect.deleteProperty(dialogPrototype, 'showModal')
    if (!close) Reflect.deleteProperty(dialogPrototype, 'close')
  }
})

it('handles an unavailable fundraiser', async () => {
  vi.spyOn(api, 'publicFundraiser').mockRejectedValue(new ApiError('Fundraiser not found', 404, {}))
  open('/fundraisers/unknown')
  expect(await screen.findByRole('heading', { name: 'Fundraiser not found' })).toBeInTheDocument()
})

it('links back to the event campaign slug for archived campaigns even in fundraising mode', async () => {
  vi.spyOn(api, 'publicFundraiser').mockResolvedValue({
    event: completedEvent,
    campaign: { ...campaign, slug: '2026-class-of-2016', status: 'archived' },
    hafapass,
  })
  open('/fundraisers/21')
  expect(await screen.findByRole('heading', { name: 'Alumni night' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'All fundraisers' })).toHaveAttribute('href', '/host-year/2026-class-of-2016')
})

it('reapplies the event title when navigating between alternate routes for the same fundraiser ID', async () => {
  vi.spyOn(api, 'publicFundraiser').mockResolvedValue({ event: upcomingEvent, campaign, hafapass })
  render(
    <MemoryRouter initialEntries={['/fundraisers/20']}>
      <SeoManager />
      <Link to="/host-year/events/20">Switch route</Link>
      <Routes>
        <Route path="/fundraisers/:id" element={<FundraiserDetailPage />} />
        <Route path="/host-year/events/:id" element={<FundraiserDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
  expect(await screen.findByRole('heading', { name: 'Alumni dinner' })).toBeInTheDocument()
  await waitFor(() => expect(document.title).toBe('Alumni dinner | FD Alumni Basketball'))

  fireEvent.click(screen.getByRole('link', { name: 'Switch route' }))
  await waitFor(() => expect(document.title).toBe('Alumni dinner | FD Alumni Basketball'))
})
