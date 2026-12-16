import { Link } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { useAsync } from '../lib/hooks'
import { safeHttpsHref } from '../lib/urls'
import type { MediaAsset } from '../lib/types'
import { IconArrowRight } from './Icons'

// Only an explicit home/hero tag picks the band photo. ("featured" is already
// used on imported archive entries whose image is a placeholder.)
const HOME_TAGS = new Set(['home', 'hero'])

function isScheduleGraphic(asset: Pick<MediaAsset, 'title' | 'imageUrl'>) {
  const normalized = `${asset.title} ${asset.imageUrl || ''}`.replace(/[_-]+/g, ' ')
  return /\b(schedule|playoffs\d*|bracket|ladder|flyer|logo)\b|image unavailable/i.test(normalized)
}

/**
 * Picks the home photo from the public gallery: a photo an organizer tagged
 * `home` (or `hero`) wins; otherwise the first credited action
 * photo ("Photo by …"). Returns null when the gallery has nothing usable.
 */
export function pickHomePhoto(assets: MediaAsset[]): MediaAsset | null {
  const photos = assets.filter((asset) => (asset.mediaType || 'photo') === 'photo' && safeHttpsHref(asset.imageUrl) && !isScheduleGraphic(asset))
  const tagged = photos.find((asset) => (asset.tagList || []).some((tag) => HOME_TAGS.has(tag.toLowerCase())))
  if (tagged) return tagged
  return photos.find((asset) => /^photo by\s/i.test(asset.caption || '')) || null
}

export function photoCredit(asset: Pick<MediaAsset, 'caption' | 'source'>) {
  return [asset.caption, asset.source].filter(Boolean).join(' · ')
}

/**
 * Full-bleed photo band from the tournament gallery, with the gallery's credit
 * line on the photo. The frame has a fixed aspect ratio and the caption a fixed
 * single line, so nothing below moves while the photo loads. With no usable
 * photo the same frame shows a typographic Jungle slot (photo slot waiting on
 * the board: tag a gallery photo `home`).
 */
export function HomePhotoBand({ heroImageUrl }: { heroImageUrl?: string | null }) {
  const campaignImage = safeHttpsHref(heroImageUrl)
  const frame = useRef<HTMLDivElement>(null)
  const [galleryVisible, setGalleryVisible] = useState(false)

  useEffect(() => {
    const element = frame.current
    if (!element || campaignImage || galleryVisible) return
    if (typeof IntersectionObserver !== 'function') {
      setGalleryVisible(true)
      return
    }

    // Keep the archive request out of the opening's render path.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < 0.25) return
      observer.disconnect()
      setGalleryVisible(true)
    }, { threshold: 0.25 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [campaignImage, galleryVisible])

  const loadGallery = !campaignImage && galleryVisible
  const { data, loading } = useAsync(
    () => (loadGallery ? api.publicMedia({ archive: true, limit: 60, mediaType: 'photo' }) : Promise.resolve(null)),
    [loadGallery],
  )
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const photo = campaignImage ? null : pickHomePhoto(data?.mediaAssets || [])
  const candidateSrc = campaignImage || safeHttpsHref(photo?.imageUrl)
  const src = candidateSrc === failedSrc ? null : candidateSrc
  const showFallback = !src && !loading
  const title = src ? photo?.title || 'The Jungle' : 'The Jungle · FD Gym'

  return (
    <figure className="home-photo-band" aria-busy={loading && !src ? true : undefined}>
      <div ref={frame} className={`home-photo-frame${showFallback ? ' home-photo-frame--slot' : ''}`} data-photo-slot="home-band">
        {src && (
          <img
            src={src}
            alt={photo?.title || 'FD alumni basketball at The Jungle'}
            loading="lazy"
            fetchPriority="low"
            decoding="async"
            width={1382}
            height={921}
            onError={() => setFailedSrc(src)}
          />
        )}
        {src && photo && <span className="home-photo-credit">{photoCredit(photo)}</span>}
        {showFallback && (
          <div className="home-photo-slot" aria-hidden="true">
            <img className="home-photo-slot-crest" src="/brand/fd-crest.png" alt="" width={120} height={120} />
            <span className="home-photo-slot-title">The Jungle</span>
          </div>
        )}
      </div>
      <figcaption className="home-photo-caption">
        <span className="home-photo-title">{title}</span>
        <Link to="/gallery" className="home-photo-link">More photos <IconArrowRight size={14} /></Link>
      </figcaption>
    </figure>
  )
}
