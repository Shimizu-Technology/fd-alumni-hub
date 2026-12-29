import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { PublicLayout } from '../../components/PublicLayout'
import * as backendHook from '../../hooks/useBackendAvailability'
import { api } from '../../lib/api'
import { offlineSiteMode, type SiteModeAdmin, type SitePublication } from '../../lib/siteMode'
import { AdminSiteModePage } from './AdminSiteModePage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const previous: SitePublication = {
  id: '1', versionNumber: 1, mode: 'schedule_ready', tournamentId: '10', hostCampaignId: null,
  sectionOverrides: {}, recapHeadline: null, recapSummary: null, handoffBannerEnabled: false,
  publishedAt: '2026-11-22T08:00:00Z', publishedByName: 'Alumni Organizer', restoredFromId: null,
}
const current: SitePublication = {
  id: '2', versionNumber: 2, mode: 'fundraising', tournamentId: '10', hostCampaignId: null,
  sectionOverrides: {}, recapHeadline: null, recapSummary: null, handoffBannerEnabled: false,
  publishedAt: '2026-11-23T08:00:00Z', publishedByName: 'Alumni Organizer', restoredFromId: null,
}
const configuration: SiteModeAdmin = {
  current, siteMode: { ...offlineSiteMode, versionNumber: 2, publishedAt: current.publishedAt, publishedByName: current.publishedByName },
  history: [current, previous], campaigns: [], readiness: offlineSiteMode.readiness,
  tournaments: [{ id: '10', year: 2090, name: 'Alumni Tournament', startDate: '2090-07-01', endDate: '2090-07-20', status: 'upcoming', gameCount: 2, schedulePublished: false }],
  suggestedMode: 'schedule_ready', actions: ['publish', 'restore'],
}

function mockRequests(actions = configuration.actions) {
  const load = vi.spyOn(api, 'adminSiteMode').mockResolvedValue({ ...configuration, actions })
  const preview = vi.spyOn(api, 'previewSiteMode').mockImplementation(async (settings) => ({
    previewSiteMode: {
      ...offlineSiteMode,
      mode: settings.mode,
      schedulePublished: settings.publishSchedule,
      isPreview: true,
      sections: {
        ...offlineSiteMode.sections,
        fundraisers: settings.mode === 'fundraising',
        schedule: settings.mode === 'schedule_ready' && settings.publishSchedule,
        tonight: settings.mode === 'tournament_live',
        recap: settings.mode === 'tournament_recap',
      },
      recap: {
        headline: settings.recapHeadline || null,
        summary: settings.recapSummary || null,
        handoffBannerEnabled: settings.handoffBannerEnabled,
      },
    },
    changes: { appearing: settings.publishSchedule ? ['schedule'] : [], disappearing: [] },
    warnings: ['Choose an active host campaign.'],
  }))
  const publish = vi.spyOn(api, 'publishSiteMode').mockResolvedValue({})
  const restore = vi.spyOn(api, 'restoreSiteMode').mockResolvedValue({})
  return { load, preview, publish, restore }
}

it('disables no-op publish, hides Restore on current version, previews mode-matched home, and publishes/restores', async () => {
  const { load, preview, publish, restore } = mockRequests()
  render(<MemoryRouter><AdminSiteModePage /></MemoryRouter>)

  await screen.findByText('Choose an active host campaign.')
  expect(screen.getByRole('button', { name: 'Publish change' })).toBeDisabled()
  expect(screen.getByText('No changes to publish.')).toBeInTheDocument()
  // Fundraising preview shows neutral meter placeholder (no fabricated dollar amounts)
  expect(screen.getByText('Fundraising goal meter')).toBeInTheDocument()
  expect(screen.queryByText(/\$18,500/)).not.toBeInTheDocument()

  // The phone preview has no row of links before the season, just like the site
  expect(screen.getByRole('navigation', { name: 'Preview navigation' })).toHaveTextContent(/^Menu$/)

  // Current version (v2) has Current badge and NO Restore button; v1 keeps Restore
  expect(screen.getByText('Current')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Restore version 2' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Restore version 1' })).toBeEnabled()

  // Switching to Schedule Ready enables publish and updates preview
  fireEvent.click(screen.getByRole('button', { name: /Schedule Ready/ }))
  fireEvent.click(screen.getByLabelText('Publish schedule with this update'))
  expect(await screen.findByText('Show Schedule')).toBeInTheDocument()
  expect(screen.getByText('Upcoming tip-offs')).toBeInTheDocument()
  expect(screen.queryByText('No changes to publish.')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Publish change' })).toBeEnabled()
  expect(preview).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'schedule_ready', tournamentId: '10', publishSchedule: true }), expect.any(AbortSignal))
  fireEvent.click(screen.getByRole('button', { name: 'Desktop' }))
  expect(screen.getByRole('button', { name: 'Desktop' })).toHaveAttribute('aria-pressed', 'true')

  // Switching to Tournament Live renders scoreboard + Tonight at The Jungle preview
  fireEvent.click(screen.getByRole('button', { name: /Tournament Live/ }))
  expect(await screen.findByText('The Jungle Scoreboard')).toBeInTheDocument()
  expect(screen.getByText('Tonight at The Jungle')).toBeInTheDocument()

  // Switching to Tournament Recap renders Champions & Season Recap preview
  fireEvent.click(screen.getByRole('button', { name: /Tournament Recap/ }))
  expect(await screen.findByText('Champions & Season Recap')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Publish change' }))
  await waitFor(() => expect(publish).toHaveBeenCalledWith(expect.objectContaining({ mode: 'tournament_recap', publishSchedule: true })))
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
  fireEvent.click(screen.getByRole('button', { name: 'Restore version 1' }))
  await waitFor(() => expect(restore).toHaveBeenCalledWith('1'))
  await waitFor(() => expect(load).toHaveBeenCalledTimes(3))
})

it('lets a view-only organizer preview without publishing or restoring', async () => {
  mockRequests([])
  render(<MemoryRouter><AdminSiteModePage /></MemoryRouter>)
  await screen.findByText('Choose an active host campaign.')
  expect(screen.getByRole('button', { name: 'Publish change' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Restore version 1' })).toBeDisabled()
})

it('opens the linked season as a recap draft without publishing', async () => {
  const { preview, publish } = mockRequests()
  render(<MemoryRouter initialEntries={['/admin/site-mode?mode=tournament_recap&tournamentId=10']}><AdminSiteModePage /></MemoryRouter>)
  expect(await screen.findByRole('button', { name: /Tournament Recap/i })).toHaveAttribute('aria-pressed', 'true')
  await waitFor(() => expect(preview).toHaveBeenLastCalledWith(expect.objectContaining({
    mode: 'tournament_recap', tournamentId: '10', publishSchedule: false,
  }), expect.any(AbortSignal)))
  expect(screen.getByRole('button', { name: 'Publish change' })).toBeEnabled()
  expect(publish).not.toHaveBeenCalled()
})

it('hides recap tournament alerts in PublicLayout while keeping urgent alerts for a newer active season', async () => {
  vi.spyOn(backendHook, 'useBackendAvailabilityContext').mockReturnValue({
    status: 'available', isUnavailable: false, isChecking: false,
    retry: vi.fn(async () => {}), reportUnavailable: vi.fn(), reportAvailable: vi.fn(),
  })
  vi.spyOn(api, 'publicSiteMode').mockResolvedValue({
    siteMode: {
      ...offlineSiteMode,
      mode: 'tournament_recap',
      tournament: { id: '2026', year: 2026, name: '2026 Alumni', startDate: '2026-07-01', endDate: '2026-07-20', status: 'completed' },
    },
    alerts: [
      {
        id: 'alert-recap',
        tournamentId: '2026',
        severity: 'urgent',
        title: 'Old typhoon delay',
        message: '2026 games pushed 1 hour',
        active: true,
        startsAt: null,
        expiresAt: null,
        createdAt: '2026-07-10T08:00:00Z',
      },
      {
        id: 'alert-site',
        tournamentId: null,
        severity: 'warning',
        title: 'General parking reminder',
        message: 'West lot',
        active: true,
        startsAt: null,
        expiresAt: null,
        createdAt: '2026-07-10T08:00:00Z',
      },
      {
        id: 'alert-next',
        tournamentId: '2027',
        severity: 'urgent',
        title: '2027 urgent safety alert',
        message: 'Check gym status',
        active: true,
        startsAt: null,
        expiresAt: null,
        createdAt: '2027-06-25T08:00:00Z',
      },
    ],
  })
  render(
    <MemoryRouter initialEntries={['/history']}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/history" element={<div>History content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  expect(await screen.findByText('History content')).toBeInTheDocument()
  expect(screen.queryByText('Old typhoon delay')).not.toBeInTheDocument()
  expect(screen.queryByText('General parking reminder')).not.toBeInTheDocument()
  expect(screen.getByText('2027 urgent safety alert')).toBeInTheDocument()
})

it('shows the no-champions readiness warning prominently in the preview/publish panel for tournament_recap', async () => {
  const noChampionsWarning =
    'No champions are recorded for this season yet — visitors will see the recap without champion cards until you add them.'
  vi.spyOn(api, 'adminSiteMode').mockResolvedValue(configuration)
  vi.spyOn(api, 'previewSiteMode').mockImplementation(async (settings) => ({
    previewSiteMode: {
      ...offlineSiteMode,
      mode: settings.mode,
      isPreview: true,
      sections: { ...offlineSiteMode.sections, recap: settings.mode === 'tournament_recap' },
      recap: {
        headline: settings.recapHeadline || null,
        summary: settings.recapSummary || null,
        handoffBannerEnabled: settings.handoffBannerEnabled,
      },
    },
    changes: { appearing: [], disappearing: [] },
    warnings: settings.mode === 'tournament_recap' ? [noChampionsWarning] : [],
  }))

  render(<MemoryRouter><AdminSiteModePage /></MemoryRouter>)
  await screen.findByRole('button', { name: /Tournament Recap/ })

  fireEvent.click(screen.getByRole('button', { name: /Tournament Recap/ }))
  fireEvent.change(screen.getByLabelText('Recap headline'), { target: { value: '2090 Recap' } })

  const warningBox = await screen.findByRole('status', { name: 'Readiness warnings' })
  expect(warningBox).toHaveTextContent('Before you publish')
  expect(warningBox).toHaveTextContent(noChampionsWarning)
})
