import { useState } from 'react'
import { formatGuamDate } from '../../lib/datetime'
import { photoNote, sourceName } from '../../lib/photos'
import { softenShoutedTitle } from '../../lib/titleCase'
import { safeHttpsHref } from '../../lib/urls'
import type { Article } from '../../lib/types'
import { isRealArticleImage } from '../../lib/articles'
import { IconExternal } from '../Icons'
import { Photo } from './Photo'

/** Imported rows carry a filler line instead of a real excerpt. */
function realExcerpt(value?: string | null) {
  // An old theme left its layout codes in some excerpts: "[sixcol_five_last]".
  const text = value?.replace(/\[\/?[a-z]+_[a-z_]+[^\]]*\]/g, '').trim()
  return text && !/^historical fd alumni coverage/i.test(text) ? text : null
}

/** Imported headlines don't always match the paper's own words. */
export function HeadlineNote() {
  return <p className="news-note">Some headlines are reworded. Each one links to the original story.</p>
}

export function StoryList({ articles, step = 12, showYear = false, without }: {
  articles: Article[]
  step?: number
  showYear?: boolean
  /** A picture the page already shows at the top. */
  without?: string | null
}) {
  const [count, setCount] = useState(step)
  // No button for the sake of one more story.
  const shown = articles.length === count + 1 ? count + 1 : count
  // Two papers often ran the same picture. It shows once.
  const pictured = new Set(articles.filter((article, index) => isRealArticleImage(article.imageUrl) && article.imageUrl !== without && !photoNote(article.imageUrl)?.same
    && articles.findIndex((other) => other.imageUrl === article.imageUrl) === index).map((article) => article.id))
  return (
    <>
      <ul className="story-list">
        {articles.slice(0, shown).map((article) => {
          const href = safeHttpsHref(article.url)
          const when = article.publishedAt ? formatGuamDate(article.publishedAt) : showYear && article.tournamentYear ? String(article.tournamentYear) : null
          const excerpt = realExcerpt(article.excerpt)
          const body = (
            <>
              <span className="story-copy">
                <strong>{softenShoutedTitle(article.title)}</strong>
                {excerpt && <span>{excerpt}</span>}
                <small>{sourceName(article.source)}{sourceName(article.source) && when && ' · '}<span className="story-when">{when}{href && <>&nbsp;<IconExternal size={15} /></>}</span></small>
              </span>
              {pictured.has(article.id) && <Photo className="story-photo" url={article.imageUrl} alt="" ratio="4 / 3" sizes="(min-width: 900px) 12rem, 7rem" />}
            </>
          )
          return <li key={article.id}>{href ? <a href={href} target="_blank" rel="noreferrer">{body}</a> : <div>{body}</div>}</li>
        })}
      </ul>
      {articles.length > shown && <p className="fd-more"><button type="button" className="fd-btn fd-btn--line" onClick={() => setCount(shown + step)}>Show {Math.min(step, articles.length - shown)} more</button></p>}
    </>
  )
}
