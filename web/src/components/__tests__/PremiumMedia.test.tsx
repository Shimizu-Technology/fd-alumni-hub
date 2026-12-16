import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { ArticleThumb } from '../ArticleThumb'
import { HomePhotoBand } from '../HomePhotoBand'

const firstPhoto = 'https://example.com/first.jpg'
const replacementPhoto = 'https://example.com/replacement.jpg'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('shows the Jungle slot after a campaign photo fails and renders its replacement', async () => {
  const { rerender } = render(<MemoryRouter><HomePhotoBand heroImageUrl={firstPhoto} /></MemoryRouter>)
  const photo = screen.getByRole('img', { name: 'FD alumni basketball at The Jungle' })
  expect(photo).toHaveAttribute('src', firstPhoto)

  fireEvent.error(photo)
  const slot = await screen.findByText('The Jungle')
  expect(slot).toBeInTheDocument()
  expect(photo).not.toBeInTheDocument()

  rerender(<MemoryRouter><HomePhotoBand heroImageUrl={replacementPhoto} /></MemoryRouter>)
  expect(screen.getByRole('img', { name: 'FD alumni basketball at The Jungle' })).toHaveAttribute('src', replacementPhoto)
  expect(slot).not.toBeInTheDocument()
})

it('shows the Jungle slot after the gallery returns no photos', async () => {
  const gallery = vi.spyOn(api, 'publicMedia').mockResolvedValue({ tournament: null, mediaAssets: [] })
  render(<MemoryRouter><HomePhotoBand /></MemoryRouter>)

  const figure = screen.getByRole('figure')
  expect(await within(figure).findByText('The Jungle')).toBeInTheDocument()
  expect(gallery).toHaveBeenCalledWith({ archive: true, limit: 60, mediaType: 'photo' })
  expect(within(figure).queryByRole('img')).not.toBeInTheDocument()
  expect(figure).not.toHaveAttribute('aria-busy')
})

it('shows the publisher and year after an article photo fails and renders its replacement', () => {
  const { container, rerender } = render(<ArticleThumb src={firstPhoto} source="Guam Sports Network" year={2027} />)
  const photo = container.querySelector('img')!
  expect(photo).toHaveAttribute('src', firstPhoto)

  fireEvent.error(photo)
  expect(screen.getByText('GSPN')).toBeInTheDocument()
  expect(screen.getByText('2027')).toBeInTheDocument()
  expect(photo).not.toBeInTheDocument()

  rerender(<ArticleThumb src={replacementPhoto} source="Guam Sports Network" year={2027} />)
  expect(container.querySelector('img')).toHaveAttribute('src', replacementPhoto)
  expect(screen.queryByText('GSPN')).not.toBeInTheDocument()
})
