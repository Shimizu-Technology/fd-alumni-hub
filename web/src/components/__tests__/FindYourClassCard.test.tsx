import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { staticChampionRecords } from '../../lib/staticChampions'
import { FindYourClassCard } from '../FindYourClassCard'

function mockCanvasForPng() {
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    globalAlpha: 1,
    textAlign: 'center',
    font: '',
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
    callback(new Blob(['png-bytes'], { type: 'image/png' }))
  })
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('defaults to the host class and credits its shared Maroon title offline', () => {
  render(<MemoryRouter><FindYourClassCard hostClassYear={2017} /></MemoryRouter>)
  expect(screen.getByRole('heading', { name: 'Class of 2017' })).toBeInTheDocument()
  expect(screen.getByText('Host Class')).toBeInTheDocument()
  expect(screen.getByText('2024 Maroon Champs · 58–56')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'View class profile' })).toHaveAttribute('href', '/classes/17')
})

it('finds dynasties and division titles from the bundled archive with partial live data', () => {
  const championRecords = staticChampionRecords().filter(({ year }) => year === 2026)
  render(<MemoryRouter><FindYourClassCard championRecords={championRecords} hostClassYear={2040} /></MemoryRouter>)
  const year = screen.getByLabelText('Graduating year')
  expect(year).toHaveValue('2017')
  expect(within(year).getAllByRole('option')).toHaveLength(53)

  fireEvent.click(screen.getByRole('button', { name: '00s' }))
  expect(year).toHaveValue('2007')
  fireEvent.change(year, { target: { value: '2006' } })
  expect(screen.getByText('8× Champions')).toBeInTheDocument()

  fireEvent.change(year, { target: { value: '1982' } })
  expect(screen.getByText('7× Champions')).toBeInTheDocument()
  fireEvent.change(year, { target: { value: '1991' } })
  expect(screen.getByText(/2018 Gold Champs/)).toBeInTheDocument()
  expect(screen.getByText('2026 Platinum Champs · 41–20')).toBeInTheDocument()

  fireEvent.change(year, { target: { value: '2003' } })
  expect(screen.getByText('2026 Gold Champs')).toBeInTheDocument()
  expect(screen.getAllByText('2026 Gold Champs')).toHaveLength(1)
  fireEvent.change(year, { target: { value: '2026' } })
  expect(screen.getByText('FD Alumni Class')).toBeInTheDocument()
})

it('does not double-count titles when live API records normalize editionLabel differently', () => {
  const live2024 = staticChampionRecords()
    .filter(({ year, bracket }) => year === 2024 && bracket === 'maroon')
    .map((record) => ({ ...record, id: 'api-2024-maroon', editionLabel: 'Maroon' }))
  render(<MemoryRouter><FindYourClassCard championRecords={live2024} hostClassYear={2017} /></MemoryRouter>)
  expect(screen.getByText('1× Champions')).toBeInTheDocument()
})

it('links to a safely encoded WhatsApp share with the selected class URL', () => {
  render(<MemoryRouter><FindYourClassCard hostClassYear={2006} /></MemoryRouter>)
  const share = screen.getByRole<HTMLAnchorElement>('link', { name: 'Share to WhatsApp' })
  expect(share).toHaveAttribute('target', '_blank')
  expect(share).toHaveAttribute('rel', 'noopener noreferrer')
  const url = new URL(share.href)
  expect(url.origin).toBe('https://wa.me')
  expect(url.searchParams.get('text')).toContain('FD Class of 2006 at The Jungle · 8× Champions')
  expect(url.searchParams.get('text')).toContain(`${window.location.origin}/classes/06`)
})

it.each(['returns null', 'throws'])('reports that image export is unavailable when canvas %s', async (failure) => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    if (failure === 'throws') throw new Error('Canvas unavailable')
    return null
  })
  render(<MemoryRouter><FindYourClassCard /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Save Card Image' }))
  await waitFor(() => {
    expect(screen.getByRole('status')).toHaveTextContent('Card image unavailable on this device.')
  })
})

it('shares the PNG card file through navigator.share({ files }) when supported', async () => {
  mockCanvasForPng()
  const shareMock = vi.fn().mockResolvedValue(undefined)
  const canShareMock = vi.fn().mockReturnValue(true)
  Object.defineProperty(navigator, 'share', { value: shareMock, configurable: true })
  Object.defineProperty(navigator, 'canShare', { value: canShareMock, configurable: true })

  render(<MemoryRouter><FindYourClassCard hostClassYear={2006} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Save Card Image' }))

  await waitFor(() => {
    expect(screen.getByRole('status')).toHaveTextContent('Card image shared.')
  })
  expect(canShareMock).toHaveBeenCalledTimes(1)
  expect(shareMock).toHaveBeenCalledTimes(1)
  const payload = shareMock.mock.calls[0]?.[0] as { files: File[]; title: string; text: string }
  expect(payload.files).toHaveLength(1)
  expect(payload.files[0].name).toBe('fd-class-of-2006-legacy.png')
  expect(payload.files[0].type).toBe('image/png')
  expect(payload.title).toBe('FD Class of 2006 Legacy Card')
})

it('handles Web Share AbortError cleanly without setting an error status', async () => {
  mockCanvasForPng()
  const abortError = new DOMException('User cancelled share', 'AbortError')
  const shareMock = vi.fn().mockRejectedValue(abortError)
  const canShareMock = vi.fn().mockReturnValue(true)
  Object.defineProperty(navigator, 'share', { value: shareMock, configurable: true })
  Object.defineProperty(navigator, 'canShare', { value: canShareMock, configurable: true })

  render(<MemoryRouter><FindYourClassCard hostClassYear={2017} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Save Card Image' }))

  await waitFor(() => {
    expect(shareMock).toHaveBeenCalledTimes(1)
  })
  expect(screen.getByRole('status')).toHaveTextContent('')
})

it('falls back to anchor download when navigator.share with files is unsupported', async () => {
  mockCanvasForPng()
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })

  const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fd-legacy-card')
  const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

  render(<MemoryRouter><FindYourClassCard hostClassYear={2017} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Save Card Image' }))

  await waitFor(() => {
    expect(screen.getByRole('status')).toHaveTextContent('Card image ready — check your downloads.')
  })
  expect(createObjectUrlSpy).toHaveBeenCalledTimes(1)
  expect(clickSpy).toHaveBeenCalledTimes(1)
  expect(revokeObjectUrlSpy).not.toHaveBeenCalled()
  await waitFor(() => {
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:fd-legacy-card')
  }, { timeout: 2000 })
})
