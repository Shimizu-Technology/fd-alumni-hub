import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { isThumbnail, photoNote, photoSrcSet } from '../../lib/photos'
import { IconClose } from '../Icons'
import { Photo } from './Photo'

const ownShape = (url: string) => { const note = photoNote(url); return note?.w && note.h ? `${note.w} / ${note.h}` : '4 / 5' }

export type WallPhoto = { url: string; caption?: string | null; credit?: string | null; href?: string | null }

/**
 * A wall of photos that opens each one full size, with its caption and credit.
 * Shows a first batch and grows on request, so a phone never gets it all.
 */
export function PhotoWall({ photos, label, step = 12, lead: wantLead = false, whole = false }: {
  photos: WallPhoto[]
  label: string
  step?: number
  lead?: boolean
  /** Flyers have words up to the edges, so they are shown whole, never cropped. */
  whole?: boolean
}) {
  const [count, setCount] = useState(step)
  const [index, setIndex] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const photo = index === null ? null : photos[Math.min(index, photos.length - 1)]

  useEffect(() => {
    if (index === null || !dialog.current || dialog.current.open) return
    dialog.current.showModal?.()
  }, [index])

  function close() {
    dialog.current?.close?.()
    setIndex(null)
    opener.current?.focus()
  }
  const move = (offset: number) => setIndex((current) => ((current ?? 0) + offset + photos.length) % photos.length)
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    move(event.key === 'ArrowLeft' ? -1 : 1)
  }

  if (!photos.length) return null
  // A big first photo keeps an odd number of tiles from leaving a hole.
  const odd = Math.min(step, photos.length) % 2 === 1 && photos.length > 1
  // Thumbnails show at their own size, square and uncut.
  const small = !whole && photos.every((item) => isThumbnail(item.url))
  const lead = odd && !whole && !small && (wantLead || photos.length < step)
  const more = lead ? step - 1 : step
  const credits = [...new Set(photos.slice(0, count).flatMap((item) => item.credit?.replace(/^photos?(?: by|:)\s*/i, '') || []))]
  return (
    <>
      <ul className={`photo-wall${lead ? ' photo-wall--lead' : ''}${photos.length === 1 ? ' photo-wall--one' : ''}${small ? ' photo-wall--small' : ''}${whole ? ' photo-wall--whole' : ''}${whole && photos.length < 5 ? ' photo-wall--few' : ''}`}>
        {photos.slice(0, count).map((item, position) => (
          <li key={`${item.url}-${position}`}>
            <button type="button" aria-label={`Open ${label} ${position + 1}${item.caption ? `, ${item.caption}` : ''}`}
              onClick={(event) => { opener.current = event.currentTarget; setIndex(position) }}>
              <Photo url={item.url} alt="" ratio={whole ? ownShape(item.url) : small ? '1 / 1' : '3 / 2'} sizes={whole ? '(min-width: 900px) 33vw, 92vw' : lead && position === 0 ? '(min-width: 900px) 50vw, 100vw' : '(min-width: 900px) 25vw, 50vw'}
                fallback={<span className="photo-gone">Photo no longer available</span>} />
            </button>
          </li>
        ))}
      </ul>
      {credits.length > 0 && <p className="photo-credits">{credits.length > 1 ? 'Photos: ' : 'Photo: '}{credits.join('; ')}</p>}
      {photos.length > count && (
        <p className="fd-more"><button type="button" className="fd-btn fd-btn--line" onClick={() => setCount((value) => value + more)}>Show {Math.min(more, photos.length - count)} more</button></p>
      )}
      {photo && (
        <dialog ref={dialog} className="photo-box" aria-label={label} onKeyDown={onKeyDown}
          onCancel={(event) => { event.preventDefault(); close() }}
          onClick={(event) => { if (!(event.target as Element).closest('img, figcaption, button')) close() }}>
          <div className="photo-box-bar">
            <span aria-live="polite">{index! + 1} of {photos.length}</span>
            <button type="button" autoFocus onClick={close}>Close <IconClose size={22} /></button>
          </div>
          <figure>
            <img key={photo.url} src={photo.url} srcSet={photoSrcSet(photoNote(photo.url))} sizes="100vw" alt={photo.caption || photoNote(photo.url)?.alt || `${label} ${index! + 1}`} />
            <figcaption>
              {photo.caption && <span>{photo.caption}</span>}
              {photo.credit && <small>{photo.credit}</small>}
              {photo.href && <a className="fd-link" href={photo.href} target="_blank" rel="noreferrer">Read the story</a>}
            </figcaption>
          </figure>
          {photos.length > 1 && (
            <div className="photo-box-bar">
              <button type="button" onClick={() => move(-1)}>Previous</button>
              <button type="button" onClick={() => move(1)}>Next</button>
            </div>
          )}
        </dialog>
      )}
    </>
  )
}
