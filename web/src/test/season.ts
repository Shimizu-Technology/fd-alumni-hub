import { vi } from 'vitest'
import * as siteModeContext from '../contexts/SiteModeContext'
import { offlineSiteMode } from '../lib/siteMode'
import type { Tournament } from '../lib/types'
import { tournament } from './fundraiserFixtures'

const ignore = () => undefined
/**
 * What the layout says about the season: which tournament the site is on, and that
 * tickets are up. It asks every 45 seconds, so unless a test says so it is never old.
 */
export function inSeason(season: Tournament | null = tournament, over: object = {}) {
  const siteMode = { ...offlineSiteMode, tournament: season, sections: { ...offlineSiteMode.sections, tickets: true } }
  return vi.spyOn(siteModeContext, 'useSiteMode').mockImplementation(() => ({ siteMode, siteModeResolved: true, siteModeAt: Date.now(), alerts: [], acceptSiteMode: ignore, setHomeAlertsInline: ignore, ...over }) as never)
}
