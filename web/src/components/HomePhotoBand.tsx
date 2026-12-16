import { Link } from 'react-router-dom'
import { useState } from 'react'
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

/** Full-bleed photo band from the tournament gallery, shown with the gallery's credit line. */
export function HomePhotoBand({ heroImageUrl }: { heroImageUrl?: string | null }) {
  const campaignImage = safeHttpsHref(heroImageUrl)
  const { data, loading } = useAsync(
    () => (campaignImage ? Promise.resolve(null) : api.publicMedia({ archive: true, limit: 60, mediaType: 'photo' })),
    [campaignImage],
  )
  const [failed, setFailed] = useState(false)
  const photo = campaignImage ? null : pickHomePhoto(data?.mediaAssets || [])
  const src = campaignImage || safeHttpsHref(photo?.imageUrl)

  if (failed || (!loading && !src)) return null

  return (
    <figure className="home-photo-band" aria-busy={loading && !src ? true : undefined}>
      <div className="home-photo-frame">
        {src && (
          <img
            src={src}
            alt={photo?.title || 'FD alumni basketball at The Jungle'}
            loading="lazy"
            decoding="async"
            width={1382}
            height={921}
            onError={() => setFailed(true)}
          />
        )}
      </div>
      {src && (
        <figcaption className="home-photo-caption">
          <span className="home-photo-title">{photo?.title || 'The Jungle'}</span>
          {photo && <span className="home-photo-credit">{photoCredit(photo)}</span>}
          <Link to="/gallery" className="home-photo-link">Photo gallery <IconArrowRight size={14} /></Link>
        </figcaption>
      )}
    </figure>
  )
}
