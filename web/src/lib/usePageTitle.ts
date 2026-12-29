import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { SITE_NAME } from '../components/SeoManager'

/** Names the browser tab and shared link after what the page loaded, once it's known. */
export function usePageTitle(title?: string | null) {
  const { pathname } = useLocation()
  useEffect(() => {
    if (!title) return
    const full = `${title} | ${SITE_NAME}`
    document.title = full
    for (const selector of ['meta[name="title"]', 'meta[property="og:title"]', 'meta[name="twitter:title"]']) {
      document.head.querySelector<HTMLMetaElement>(selector)?.setAttribute('content', full)
    }
  }, [title, pathname])
}
