import { useState, type CSSProperties, type ReactNode } from 'react'
import { photoNote, photoSrcSet } from '../../lib/photos'
import { safePublicImageHref } from '../../lib/urls'

/**
 * A picture in a fixed frame. The frame holds its space before the file
 * arrives, uses the smaller copies its own site serves, falls back to the
 * original if one is missing, and to `fallback` if the picture is gone.
 * The photo site's own stamp is cropped out whole, never cut in half; print
 * `credit` here or beside the picture instead.
 */
export function Photo({ url, alt, ratio, focus, sizes = '100vw', eager = false, credit, className = '', fallback = null, children }: {
  url?: string | null
  alt?: string
  ratio?: string
  focus?: string
  sizes?: string
  eager?: boolean
  credit?: string | null
  className?: string
  fallback?: ReactNode
  children?: ReactNode
}) {
  const [failed, setFailed] = useState<{ url: string; stage: 'small' | 'all' } | null>(null)
  const href = safePublicImageHref(url)
  const note = photoNote(url)
  const stage = failed && failed.url === href ? failed.stage : null
  const show = href && !note?.dead && stage !== 'all'
  const srcSet = stage === 'small' ? undefined : photoSrcSet(note)
  const style: CSSProperties = {}
  // In a tall picture the face is near the top, so the crop stays up there.
  const place = focus || note?.focus || ((note?.h || 0) > (note?.w || 0) ? '50% 18%' : undefined)
  if (ratio) style.aspectRatio = ratio

  if (!show) {
    if (!fallback) return null
    return <div className={`fd-photo fd-photo--empty ${className}`} style={style}>{fallback}{children}</div>
  }

  return (
    <div className={`fd-photo ${className}`} style={style}>
      <img
        key={stage || 'first'}
        src={href}
        srcSet={srcSet}
        sizes={srcSet ? sizes : undefined}
        alt={alt ?? note?.alt ?? ''}
        width={note?.w}
        height={note?.h}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : undefined}
        decoding="async"
        style={{ objectPosition: place, height: note?.cut ? `${(100 / (1 - note.cut)).toFixed(1)}%` : undefined }}
        onError={() => setFailed({ url: href, stage: srcSet ? 'small' : 'all' })}
      />
      {credit && <span className="fd-photo-credit">{credit}</span>}
      {children}
    </div>
  )
}
