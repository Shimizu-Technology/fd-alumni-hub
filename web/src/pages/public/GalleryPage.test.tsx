import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { GalleryPage } from './GalleryPage'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GalleryPage', () => {
  it('says so when a photo is gone from its source', async () => {
    vi.spyOn(api, 'publicMedia').mockResolvedValue({
      tournament: null,
      mediaAssets: [
        {
          id: '10',
          tournamentId: '1',
          gameId: null,
          title: '2015 Championship Night',
          mediaType: 'photo',
          source: 'GSPN',
          imageUrl: 'https://example.com/missing-photo.jpg',
          videoUrl: null,
          articleUrl: 'https://example.com/story',
          caption: 'Archived photo',
          takenAt: '2015-07-10T00:00:00Z',
          tags: null,
          tagList: [],
          game: null,
        },
      ],
    })

    render(
      <MemoryRouter>
        <GalleryPage />
      </MemoryRouter>,
    )

    const tile = await screen.findByRole('button', { name: /Open photo 1, .*2015/ })
    fireEvent.error(tile.querySelector('img')!)

    expect(tile).toHaveTextContent('Photo no longer available')
    expect(tile.querySelector('img')).toBeNull()
  })
})
