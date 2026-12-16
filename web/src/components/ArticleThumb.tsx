import { useState } from 'react'

/** Publisher logos and nav banners stand in for missing art; treat them as "no image". */
export function isRealArticleImage(src?: string | null): src is string {
  if (!src) return false
  const file = src.split('?')[0].split('/').pop() || ''
  return !/(logo|navlogo|favicon|placeholder|default)/i.test(file)
}

function sourceMark(source?: string | null) {
  const cleaned = (source || 'FD Alumni').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\.(com|net|org|gu)$/i, '')
  if (/guam\s*sports\s*network|guamsportsnetwork/i.test(cleaned)) return 'GSPN'
  return cleaned
}

/**
 * Article thumbnail: the publisher's real image when there is one, otherwise a
 * typographic card (source and year) instead of a fake placeholder tile.
 */
export function ArticleThumb({ src, source, year }: { src?: string | null; source?: string | null; year?: number | string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (!isRealArticleImage(src) || src === failedSrc) {
    return (
      <div className="article-type-card" aria-hidden="true">
        <span className="article-type-source">{sourceMark(source)}</span>
        {year && <span className="article-type-year">{year}</span>}
      </div>
    )
  }

  return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailedSrc(src)} />
}
