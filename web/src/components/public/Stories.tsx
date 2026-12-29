import { useState } from 'react'
import { formatGuamDate } from '../../lib/datetime'
import { sourceName } from '../../lib/photos'
import { softenShoutedTitle } from '../../lib/titleCase'
import { safeHttpsHref } from '../../lib/urls'
import type { Article } from '../../lib/types'
import { isRealArticleImage } from '../ArticleThumb'
import { IconExternal } from '../Icons'
import { Photo } from './Photo'

/** Imported rows carry a filler line instead of a real excerpt. */
function realExcerpt(value?: string | null) {
  return value && !/^historical fd alumni coverage/i.test(value) ? value : null
}

export function StoryList({ articles, step = 12, showYear = false }: { articles: Article[]; step?: number; showYear?: boolean }) {
  const [count, setCount] = useState(step)
  return (
    <>
      <ul className="story-list">
        {articles.slice(0, count).map((article) => {
          const href = safeHttpsHref(article.url)
          const when = article.publishedAt ? formatGuamDate(article.publishedAt) : showYear && article.tournamentYear ? String(article.tournamentYear) : null
          const excerpt = realExcerpt(article.excerpt)
          const body = (
            <>
              <span className="story-copy">
                <strong>{softenShoutedTitle(article.title)}</strong>
                {excerpt && <span>{excerpt}</span>}
                <small>{[sourceName(article.source), when].filter(Boolean).join(' · ')}{href && <IconExternal size={15} />}</small>
              </span>
              {isRealArticleImage(article.imageUrl) && <Photo className="story-photo" url={article.imageUrl} alt="" ratio="4 / 3" sizes="(min-width: 900px) 12rem, 7rem" />}
            </>
          )
          return <li key={article.id}>{href ? <a href={href} target="_blank" rel="noreferrer">{body}</a> : <div>{body}</div>}</li>
        })}
      </ul>
      {articles.length > count && <p className="fd-more"><button type="button" className="fd-btn fd-btn--line" onClick={() => setCount((value) => value + step)}>Show {Math.min(step, articles.length - count)} more</button></p>}
    </>
  )
}
