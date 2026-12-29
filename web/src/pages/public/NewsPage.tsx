import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Band, Empty, Loading, PageTop, StaleNote, Trouble } from '../../components/public/kit'
import { SelectField } from '../../components/public/SelectField'
import { StoryList } from '../../components/public/Stories'
import { useSiteMode } from '../../contexts/SiteModeContext'
import { api } from '../../lib/api'
import { pressStories } from '../../lib/articles'
import { formatGuamDate } from '../../lib/datetime'
import { useAsync } from '../../lib/hooks'
import type { Article } from '../../lib/types'

export function NewsPage() {
  const [year, setYear] = useState<number | null>(null)
  const { data: raw, loading, error, reload } = useAsync(async () => ({
    year,
    payload: await (year ? api.publicArticles({ year, limit: 200 }) : api.publicArticles({ archive: true, limit: 200 })),
  }), [year])
  const data = raw?.year === year ? raw.payload : null
  const articles = useMemo(() => pressStories(data?.articles).sort((a, b) => storyTime(b) - storyTime(a)), [data])
  const available = raw?.payload.availableYears
  const years = useMemo(() => [...(available?.length ? available : new Set((raw?.payload.articles || []).flatMap((article) => articleYear(article) ?? [])))].sort((a, b) => b - a), [available, raw])

  return (
    <>
      <PageTop title="In the news" lead="Stories about the tournament, newest first." />
      {!year && <HostPosts />}
      <Band tone="wall" className="page-body">
        {error && data && <StaleNote onRetry={reload}>Stories couldn’t refresh. This is the last list we loaded.</StaleNote>}
        {years.length > 1 && <div className="fd-fields"><SelectField label="Year" value={year ? String(year) : ''} onChange={(value) => setYear(value ? Number(value) : null)} all="Every year" options={years.map((option) => ({ value: String(option), label: String(option) }))} /></div>}
        {error && !data ? <Trouble title="Stories didn’t load" onRetry={reload} />
          : loading && !data ? <Loading label="Loading stories" />
          : !articles.length ? <Empty title={year ? `No stories from ${year} yet` : 'No stories yet'}>Links to coverage show up here as they’re added.</Empty>
          : <><p className="news-note">Some headlines are reworded. Each one links to the original story.</p><StoryList key={year ?? 'all'} articles={articles} step={12} showYear /></>}
      </Band>
    </>
  )
}

/** What the host class has written lately. Nothing shows until it loads, and nothing at all if it can't. */
function HostPosts() {
  const { siteMode } = useSiteMode()
  const on = siteMode.sections.fundraisers
  const { data } = useAsync(() => (on ? api.publicHostYear().catch(() => null) : Promise.resolve(null)), [on])
  const posts = data?.posts.slice(0, 2) || []
  if (!data || !posts.length) return null
  const host = data.campaign.hostClass?.displayName
  return (
    <Band tone="paint" tight title={host ? `From the ${host}` : 'From the host class'}>
      <ul className="host-posts">
        {posts.map((post) => (
          <li key={post.id}><Link to={`/host-year/${data.campaign.slug}#post-${post.id}`}><strong>{post.title}</strong>{post.publishedAt && <small>{formatGuamDate(post.publishedAt)}</small>}</Link></li>
        ))}
      </ul>
    </Band>
  )
}

/** Newest first. A story with only a tournament year sits at the end of that year. */
function storyTime(article: Article) {
  const published = Date.parse(article.publishedAt || '')
  return Number.isFinite(published) ? published : Date.UTC(article.tournamentYear || 1900, 5, 1)
}

function articleYear(article: Article): number | null {
  if (article.tournamentYear) return article.tournamentYear
  if (!article.publishedAt) return null
  const year = new Date(article.publishedAt).getFullYear()
  return Number.isFinite(year) ? year : null
}
