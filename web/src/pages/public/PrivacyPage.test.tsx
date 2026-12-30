import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { api } from '../../lib/api'
import { offlineSiteMode } from '../../lib/siteMode'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('opens from the footer of any public page', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('ok')))
  vi.stubGlobal('scrollTo', vi.fn())
  vi.spyOn(api, 'publicSiteMode').mockResolvedValue({ siteMode: offlineSiteMode, alerts: [] } as never)
  render(<MemoryRouter initialEntries={['/no-such-page']}><App /></MemoryRouter>)
  expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()

  fireEvent.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Privacy' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Privacy' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'support@shimizu-technology.com' })).toHaveAttribute('href', 'mailto:support@shimizu-technology.com')
})
