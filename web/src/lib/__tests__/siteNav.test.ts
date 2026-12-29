import { expect, it } from 'vitest'
import { offlineSiteMode, type SiteMode } from '../siteMode'
import { headerLinks, quickLinks } from '../siteNav'

const link = (label: string, to: string) => ({ label, to })
const names = (links: { label: string }[]) => links.map(({ label }) => label)
const season = (mode: SiteMode['mode'], change: Partial<SiteMode>): SiteMode => ({ ...offlineSiteMode, mode, sections: { ...offlineSiteMode.sections, fundraisers: true }, ...change })

it('gives visitors and the organizers’ preview the same links', () => {
  const before = season('fundraising', { navItems: [link('Home', '/'), link('Schedule', '/schedule'), link('History', '/history')], mobileBottomNav: [link('Home', '/')] })
  expect(names(headerLinks(before))).toEqual(['Home', 'Fundraisers', 'History'])
  expect(quickLinks(before)).toEqual([])
  const live = season('tournament_live', {
    navItems: [link('Tonight', '/today'), link('Standings', '/standings')],
    mobileBottomNav: [link('Tonight', '/today'), link('Schedule', '/schedule'), link('Fundraisers', '/host-year'), { label: 'More', to: null }],
  })
  expect(names(quickLinks(live))).toEqual(['Tonight', 'Schedule', 'Standings'])
})
