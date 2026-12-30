import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { formatGuamDate, otherNight } from '../lib/datetime'
import { classDisplayLabel, classKeyFromRoute } from '../lib/history'
import { SITE_URL } from '../lib/site'

export const SITE_NAME = 'FD Alumni Basketball'
const DEFAULT_IMAGE = `${SITE_URL}/og-image.png`
const DEFAULT_DESCRIPTION = 'The Father Duenas alumni basketball tournament in The Jungle: dates, schedule, scores, every class’s titles, photos and the host class’s fundraisers.'

type SeoRoute = {
  title: string
  description: string
  robots?: string
}

const unknownRouteSeo: SeoRoute = {
  title: `Page unavailable | ${SITE_NAME}`,
  description: DEFAULT_DESCRIPTION,
  robots: 'noindex,nofollow',
}

const routeSeo: Record<string, SeoRoute> = {
  '/': {
    title: 'FD Alumni Basketball Tournament | The Jungle, Guam',
    description: DEFAULT_DESCRIPTION,
  },
  '/host-year': {
    title: `Host class fundraisers | ${SITE_NAME}`,
    description: 'Fundraisers from the class hosting this year’s FD Alumni Basketball Tournament, what they’ve raised so far and what’s coming up.',
  },
  '/today': {
    title: `Tonight in The Jungle | ${SITE_NAME}`,
    description: 'Tonight’s FD Alumni Basketball games with live scores, food, fan votes and what to know before you come.',
  },
  '/schedule': {
    title: `Schedule | ${SITE_NAME}`,
    description: 'Every FD Alumni Basketball Tournament game by day, team and division, in Guam time.',
  },
  '/bracket': {
    title: `Playoff bracket | ${SITE_NAME}`,
    description: 'Who plays who in the FD Alumni Basketball Tournament playoffs, up to the championship.',
  },
  '/standings': {
    title: `Standings | ${SITE_NAME}`,
    description: 'Pool-play wins, losses and point differential for every FD Alumni Basketball Tournament team.',
  },
  '/tickets': {
    title: `Tickets | ${SITE_NAME}`,
    description: 'Tickets for FD Alumni Basketball Tournament games and host-class fundraisers, sold on HåfaPass.',
  },
  '/teams': {
    title: `Teams | ${SITE_NAME}`,
    description: 'Every team in the FD Alumni Basketball Tournament, with its classes, games and roster.',
  },
  '/watch': {
    title: `Watch | ${SITE_NAME}`,
    description: 'Live streams and past games from the FD Alumni Basketball Tournament.',
  },
  '/info': {
    title: `Before you come | ${SITE_NAME}`,
    description: 'Where the FD Alumni Basketball Tournament is played, how tickets work and the rules in short.',
  },
  '/news': {
    title: `News | ${SITE_NAME}`,
    description: 'Stories about the FD Alumni Basketball Tournament from Guam’s papers and sports sites.',
  },
  '/gallery': {
    title: `Photos and videos | ${SITE_NAME}`,
    description: 'Photos and videos from the FD Alumni Basketball Tournament, year by year.',
  },
  '/history': {
    title: `Champions and history | ${SITE_NAME}`,
    description: 'FD Alumni Basketball Tournament champions, final scores and photos, year by year.',
  },
  '/sponsors': {
    title: `Sponsors | ${SITE_NAME}`,
    description: 'The businesses behind the FD Alumni Basketball Tournament.',
  },
  '/privacy': {
    title: `Privacy | ${SITE_NAME}`,
    description: 'What the FD Alumni Basketball Tournament site collects, why, who handles it, and how to ask for a correction or removal.',
  },
}

/** "/classes/06" is the Class of 2006. */
function classTitle(pathname: string) {
  let name = pathname.split('/').filter(Boolean)[1]
  try { name = decodeURIComponent(name) } catch { /* keep it as typed */ }
  const key = classKeyFromRoute(name)
  return key ? classDisplayLabel(key) : 'Class'
}

export function seoForPath(pathname: string, search = ''): SeoRoute {
  // Another night's page carries its own date, never "tonight".
  const night = pathname === '/today' ? otherNight(search) : null
  if (night) {
    return {
      title: `${formatGuamDate(night, { weekday: 'long', month: 'long' })} | ${SITE_NAME}`,
      description: 'FD Alumni Basketball games, food and updates for this date in The Jungle.',
    }
  }

  if (pathname.startsWith('/admin')) {
    return {
      title: `Admin | ${SITE_NAME}`,
      description: 'For tournament organizers.',
      robots: 'noindex,nofollow',
    }
  }

  if (pathname.startsWith('/fundraisers/') || pathname.startsWith('/host-year/events/')) {
    return {
      title: `Fundraiser | ${SITE_NAME}`,
      description: 'When and where it is, how to get in, and what it raised for the class hosting the FD Alumni Basketball Tournament.',
    }
  }

  if (pathname.startsWith('/host-year/')) {
    return routeSeo['/host-year']
  }

  if (pathname.startsWith('/history/')) {
    const year = pathname.split('/').filter(Boolean)[1]
    return {
      title: `${year || 'Past'} tournament | ${SITE_NAME}`,
      description: `Champions, scores, photos and stories from the ${year ? `${year} ` : ''}FD Alumni Basketball Tournament.`,
    }
  }

  if (pathname.startsWith('/classes/')) {
    return {
      title: `${classTitle(pathname)} | ${SITE_NAME}`,
      description: 'One class’s banner, titles, teams, photos and games in the FD Alumni Basketball Tournament.',
    }
  }

  if (pathname.startsWith('/teams/')) {
    return {
      title: `Team | ${SITE_NAME}`,
      description: 'A team’s games, record and roster in the FD Alumni Basketball Tournament.',
    }
  }

  return routeSeo[pathname] || unknownRouteSeo
}

function upsertMeta(selector: string, attributes: Record<string, string>) {
  let element = document.head.querySelector<HTMLMetaElement>(selector)

  if (!element) {
    element = document.createElement('meta')
    document.head.appendChild(element)
  }

  const target = element
  Object.entries(attributes).forEach(([key, value]) => target.setAttribute(key, value))
}

function upsertLink(selector: string, attributes: Record<string, string>) {
  let element = document.head.querySelector<HTMLLinkElement>(selector)

  if (!element) {
    element = document.createElement('link')
    document.head.appendChild(element)
  }

  const target = element
  Object.entries(attributes).forEach(([key, value]) => target.setAttribute(key, value))
}

export function SeoManager() {
  const location = useLocation()

  useEffect(() => {
    const route = seoForPath(location.pathname, location.search)
    const canonicalUrl = `${SITE_URL}${location.pathname === '/' ? '/' : location.pathname}`
    const robots = route.robots || 'index,follow'

    document.title = route.title

    upsertMeta('meta[name="title"]', { name: 'title', content: route.title })
    upsertMeta('meta[name="description"]', { name: 'description', content: route.description })
    upsertMeta('meta[name="robots"]', { name: 'robots', content: robots })

    upsertMeta('meta[property="og:url"]', { property: 'og:url', content: canonicalUrl })
    upsertMeta('meta[property="og:title"]', { property: 'og:title', content: route.title })
    upsertMeta('meta[property="og:description"]', { property: 'og:description', content: route.description })
    upsertMeta('meta[property="og:image"]', { property: 'og:image', content: DEFAULT_IMAGE })

    upsertMeta('meta[name="twitter:url"]', { name: 'twitter:url', content: canonicalUrl })
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: route.title })
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: route.description })
    upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image', content: DEFAULT_IMAGE })

    upsertLink('link[rel="canonical"]', { rel: 'canonical', href: canonicalUrl })
  }, [location.pathname, location.search])

  return null
}
