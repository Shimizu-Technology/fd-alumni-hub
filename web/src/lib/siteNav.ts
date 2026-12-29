import type { SiteLink, SiteMode } from './siteMode'

/** The links visitors see at the top of every page. The organizers' preview uses these too, so it shows the same ones. */

export const inSeasonPaths = new Set(['/today', '/schedule', '/teams', '/standings', '/bracket', '/watch'])

export function hidesInSeason(siteMode: SiteMode): boolean {
  return siteMode.mode === 'fundraising' && !siteMode.schedulePublished
}

function shown(links: SiteLink[], siteMode: SiteMode) {
  return hidesInSeason(siteMode) ? links.filter((item) => !inSeasonPaths.has(item.to)) : links
}

/** While the host class is fundraising, that page is what most visitors came for, so it sits next to Home. */
export function headerLinks(siteMode: SiteMode): SiteLink[] {
  const { mode, sections, navItems: links } = siteMode
  if (mode !== 'fundraising' || !sections.fundraisers || links.some((item) => item.to === '/host-year')) return shown(links, siteMode)
  const after = links.findIndex((item) => item.to === '/') + 1
  return shown([...links.slice(0, after), { label: 'Fundraisers', to: '/host-year' }, ...links.slice(after)], siteMode)
}

/**
 * The short row under the header on a phone. It only earns its place once there
 * are games to look up. On game nights people want the standings in it;
 * fundraisers stay in the menu.
 */
export function quickLinks(siteMode: SiteMode): SiteLink[] {
  const { mode, navItems: links, mobileBottomNav } = siteMode
  if (mode === 'fundraising') return []
  const short = mobileBottomNav.filter((item): item is SiteLink => item.to !== null)
  const standings = links.find((item) => item.to === '/standings')
  if (mode !== 'tournament_live' || !standings || short.some((item) => item.to === '/standings')) return short
  return short.map((item) => (item.to === '/host-year' ? standings : item))
}
