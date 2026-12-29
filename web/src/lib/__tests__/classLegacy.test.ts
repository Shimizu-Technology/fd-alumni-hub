import { expect, it } from 'vitest'
import { bannerFoot, classLegacy, legacyHeadline, mergeChampionRecords, titleBreakdown } from '../classLegacy'

const records = mergeChampionRecords()
const read = (year: number) => {
  const legacy = classLegacy(year, records)
  return [legacyHeadline(legacy), titleBreakdown(legacy), bannerFoot(legacy).headline, ...bannerFoot(legacy).notes]
}

it.each([
  [2006, ['8-time champions', null, '8-time champions']],
  [1991, ['7-time champions', '5 main titles, Gold 2018, Platinum 2026', '7-time champions', 'Gold 2018, Platinum 2026']],
  [2003, ['3-time champions', '1 main title, Gold 2024 and 2026', '3-time champions', 'with 1999, 2001 and 2002', 'Gold 2024 and 2026']],
  [1999, ['3-time Gold champions', null, '3-time Gold champions', 'with 2001 and 2003']],
  [2017, ['2024 champions with 2016', null, 'Champions', 'with 2016']],
  [1965, [null, null, 'Father Duenas', 'Memorial School']],
])('sums up the Class of %i', (year, words) => {
  expect(read(year)).toEqual(words)
})
