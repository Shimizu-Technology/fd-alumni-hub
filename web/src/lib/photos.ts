import notesData from '../../../data/historical/photo-notes.json'
import { safePublicImageHref } from './urls'
import type { MediaAsset } from './types'

export type PagePhoto = 'tickets' | 'today' | 'schedule' | 'bracket' | 'teams' | 'standings' | 'sponsors' | 'info' | 'missing'

/**
 * What the archive knows about a photo beyond its URL: true size, smaller
 * copies the photo's own site already serves, who took it, who is in it, and
 * where to crop. Photos without a note still work; they just load full size.
 */
export type PhotoNote = {
  url: string
  /** Pixel size, so space is held before the photo arrives. */
  w?: number
  h?: number
  /** Smaller copies on the same site, as [width, height]. */
  v?: [number, number][]
  alt?: string
  credit?: string
  year?: number
  /** Two-digit class keys in the photo. */
  classes?: string[]
  /**
   * team = a team photo that can stand for the class. flyer = a poster or
   * bracket sheet people may want to read. graphic = a logo, blank form or stock picture
   * that came in with the import; it is never shown.
   */
  kind?: 'team' | 'action' | 'crowd' | 'ceremony' | 'flyer' | 'graphic'
  /** CSS object-position for tight crops. */
  focus?: string
  /** Bottom share of the picture taken up by the photo site's stamp. Hidden where the credit is printed instead. */
  cut?: number
  /** Opens the home page until the host class picks its own. */
  hero?: boolean
  /** The same picture as another one on file, so a page never shows both. */
  same?: boolean
  /** Shown on the home page, in this order, unless organizers tag photos `home`. */
  pick?: number
  /** The one page this picture belongs to, so pages don't repeat each other. */
  page?: PagePhoto
  /** The picture no longer loads at its source. */
  dead?: boolean
}

export const photoNotes = notesData as PhotoNote[]
const byUrl = new Map(photoNotes.map((note) => [note.url, note]))

export function photoNote(url?: string | null): PhotoNote | null {
  return (url && byUrl.get(url)) || null
}

export function pagePhoto(page: PagePhoto) {
  return photoNotes.find((note) => note.page === page && !note.dead) || null
}

export function photoSrcSet(note?: PhotoNote | null) {
  if (!note?.v?.length || !note.w) return undefined
  const match = note.url.match(/^(.+?)(?:-scaled)?\.(\w+)$/)
  if (!match) return undefined
  return [...note.v.map(([w, h]) => `${match[1]}-${w}x${h}.${match[2]} ${w}w`), `${note.url} ${note.w}w`].join(', ')
}

/** Best team photo for a class: the newest one on file. */
export function classTeamPhoto(key: string) {
  return photoNotes
    .filter((note) => note.kind === 'team' && !note.dead && (note.w || 0) >= 600 && note.classes?.includes(key))
    .sort((a, b) => (b.year || 0) - (a.year || 0))[0] || null
}

export function classPhotos(key: string) {
  return photoNotes
    .filter((note) => !note.dead && !isPrinted(note) && note.classes?.includes(key))
    .sort((a, b) => Number(b.kind === 'team') - Number(a.kind === 'team') || (b.year || 0) - (a.year || 0))
}

function isPrinted(note?: PhotoNote | null) {
  return note?.kind === 'graphic' || note?.kind === 'flyer'
}

const GRAPHIC = /\b(schedule|playoffs\d*|bracket|ladder|flyer|logo)\b|image unavailable/i

/** A real photo that still loads, not a flyer, bracket sheet or logo. */
export function isRealPhoto(asset: Pick<MediaAsset, 'title' | 'imageUrl' | 'mediaType'>) {
  if ((asset.mediaType || 'photo') !== 'photo' || !safePublicImageHref(asset.imageUrl)) return false
  const note = photoNote(asset.imageUrl)
  if (note?.dead || isPrinted(note)) return false
  if (note?.kind) return true
  return !GRAPHIC.test(`${asset.title} ${asset.imageUrl || ''}`.replace(/[_-]+/g, ' '))
}

/** A poster, schedule or bracket sheet. Logos and stock pictures don't count. */
export function isFlyer(asset: Pick<MediaAsset, 'title' | 'imageUrl' | 'mediaType'>) {
  if ((asset.mediaType || 'photo') !== 'photo' || !safePublicImageHref(asset.imageUrl)) return false
  const note = photoNote(asset.imageUrl)
  if (note?.dead) return false
  if (note?.kind) return note.kind === 'flyer'
  const words = `${asset.title} ${asset.imageUrl || ''}`.replace(/[_-]+/g, ' ')
  return GRAPHIC.test(words) && !/logo|image unavailable/i.test(words)
}

const HOME_TAGS = new Set(['home', 'hero'])

export function isHomeTagged(asset: Pick<MediaAsset, 'tagList'>) {
  return (asset.tagList || []).some((tag) => HOME_TAGS.has(tag.toLowerCase()))
}

/** "Photo by …" captions and source names, as one credit line. */
export function photoCredit(asset: Pick<MediaAsset, 'caption' | 'source' | 'imageUrl'>) {
  const noted = photoNote(asset.imageUrl)?.credit
  if (noted) return noted
  const by = asset.caption?.match(/^photo by\s+[^-–·]+/i)?.[0].trim()
  return [by, sourceName(asset.source)].filter(Boolean).join(' · ')
}

export function sourceName(source?: string | null) {
  const value = (source || '').trim()
  if (/guamsportsnetwork|^gspn/i.test(value)) return 'Guam Sports Network'
  if (/postguam|guam\s*daily\s*post/i.test(value)) return 'The Guam Daily Post'
  if (/guampdn|pacific\s*daily/i.test(value)) return 'Pacific Daily News'
  return value
}

/** Some old stories only kept a 200px copy of their picture. */
export function isThumbnail(url?: string | null) {
  return (photoNote(url)?.w || 1000) <= 300
}

/** The pictures for a wall: thumbnails stay beside their stories unless they are all there is. */
export function wallPhotos<T extends { imageUrl?: string | null }>(photos: T[]) {
  const large = photos.filter((photo) => !isThumbnail(photo.imageUrl))
  return large.length ? large : photos
}
