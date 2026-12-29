import type { ReactNode } from 'react'
import { photoNotes } from '../../lib/photos'
import { Photo } from './Photo'

/** The opening picture when the host class hasn't chosen one in the campaign. */
export const defaultHeroPhoto = photoNotes.find((note) => note.hero) || null

/** Photo first, then one line of headline, the dates, and what to do next. */
export function HomeHero({ title, kicker, facts, actions, imageUrl, photo, children }: {
  /** A picture the page picked itself, used when the host class hasn't set one. */
  photo?: { url: string; credit?: string | null } | null
  title: ReactNode
  kicker?: ReactNode
  facts?: ReactNode
  actions?: ReactNode
  imageUrl?: string | null
  children?: ReactNode
}) {
  const picture = imageUrl ? { url: imageUrl, credit: null } : photo || defaultHeroPhoto
  return (
    <section className="home-hero" aria-labelledby="home-hero-title">
      <Photo
        className="home-hero-photo"
        url={picture?.url}
        eager
        sizes="(min-width: 900px) 62vw, 150vw"
        fallback={<img className="home-hero-crest" src="/brand/fd-crest.png" alt="" width={200} height={200} />}
      />
      <div className="home-hero-copy">
        <h1 id="home-hero-title" className="fd-display">{title}</h1>
        {kicker && <p className="home-hero-kicker">{kicker}</p>}
        {facts}
        {actions && <div className="fd-actions">{actions}</div>}
        {children}
      </div>
      {picture?.credit && <p className="home-hero-credit">{picture.credit}</p>}
    </section>
  )
}
