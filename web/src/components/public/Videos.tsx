import { useState } from 'react'
import type { MediaAsset } from '../../lib/types'
import { VideoEmbedCard } from '../VideoEmbedCard'

export function VideoCards({ videos, step = 4 }: { videos: MediaAsset[]; step?: number }) {
  const [count, setCount] = useState(step)
  // A link can point straight at one video, so it has to be on the page.
  const linked = typeof window === 'undefined' ? -1 : videos.findIndex((video) => `#archive-video-${video.id}` === window.location.hash)
  const shown = Math.max(count, linked + 1)
  return (
    <>
      <div className="video-grid">{videos.slice(0, shown).map((video) => <VideoEmbedCard key={video.id} asset={video} />)}</div>
      {videos.length > shown && <p className="fd-more"><button type="button" className="fd-btn fd-btn--line" onClick={() => setCount(shown + step)}>Show {Math.min(step, videos.length - shown)} more</button></p>}
    </>
  )
}
