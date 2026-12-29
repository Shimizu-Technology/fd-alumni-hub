import { describe, expect, it } from 'vitest'
import { isRealArticleImage } from '../articles'
import { fundraiserDateStamp } from '../fundraisers'
import { isHomeTagged, isRealPhoto } from '../photos'
import type { MediaAsset } from '../types'

describe('fundraiserDateStamp', () => {
  it('uses the Guam day and month when the start is known', () => {
    const stamp = fundraiserDateStamp({ startsAt: '2026-11-20T18:00:00+10:00', dateLabel: null })
    expect(stamp.main).toBe('20')
    expect(stamp.sub).toBe('Nov 2026')
    expect(stamp.dateTime).toBe('2026-11-20T18:00:00+10:00')
  })

  it('leads with the season the organizers gave instead of TBA', () => {
    expect(fundraiserDateStamp({ startsAt: null, dateLabel: 'Target: Spring 2027 (Date TBA)' })).toMatchObject({ main: 'Spring', sub: '2027', detail: 'Date TBA' })
    expect(fundraiserDateStamp({ startsAt: null, dateLabel: 'December 2026 · Design & Drop TBA' })).toMatchObject({ main: 'Dec', sub: '2026', detail: 'Design & Drop TBA' })
  })
  it('keeps both years in an organizer-supplied date range', () => {
    expect(fundraiserDateStamp({ startsAt: null, dateLabel: 'December 2026 – January 2027' })).toMatchObject({
      main: 'December 2026 – January 2027', sub: null,
    })
  })
})

describe('gallery photos', () => {
  const asset = (overrides: Partial<MediaAsset>): MediaAsset => ({
    id: overrides.title || 'x', title: 'Photo', imageUrl: 'https://example.com/a.jpg', caption: null, source: 'guamsportsnetwork.com', mediaType: 'photo', tagList: [],
    ...overrides,
  } as MediaAsset)

  it('leaves out schedule graphics and dead placeholders', () => {
    expect(isRealPhoto(asset({ title: '2022 Playoffs Schedule Day 2', imageUrl: 'https://example.com/FD-playoffs2_schedule.jpg' }))).toBe(false)
    expect(isRealPhoto(asset({ title: 'Clutch YouTube (image unavailable)' }))).toBe(false)
    expect(isRealPhoto(asset({ title: 'Opening Night - Action Shot 9' }))).toBe(true)
  })

  it('knows a photo an organizer tagged home', () => {
    expect(isHomeTagged(asset({ tagList: ['home'] }))).toBe(true)
    expect(isHomeTagged(asset({}))).toBe(false)
  })
})

describe('isRealArticleImage', () => {
  it('treats publisher logos as no image', () => {
    expect(isRealArticleImage('https://example.com/uploads/GSPN-logo.png')).toBe(false)
    expect(isRealArticleImage('https://example.com/uploads/game-action.jpg')).toBe(true)
    expect(isRealArticleImage(null)).toBe(false)
  })
})

describe('softenShoutedTitle', () => {
  it('title-cases all-caps headlines and keeps acronyms and class years', async () => {
    const { softenShoutedTitle } = await import('../titleCase')
    expect(softenShoutedTitle("YOUTH PREVAILS: '25 SNAGS FIRST ALUMNI CROWN")).toBe("Youth Prevails: '25 Snags First Alumni Crown")
    expect(softenShoutedTitle('FD ALUMNI TOURNAMENT TIPS OFF')).toBe('FD Alumni Tournament Tips Off')
    expect(softenShoutedTitle("CLASS OF '91 MAKES FD ALUMNI HOOPS HISTORY")).toBe("Class of '91 Makes FD Alumni Hoops History")
    expect(softenShoutedTitle('SAN JOSÉ WINS TITLE')).toBe('San José Wins Title')
    expect(softenShoutedTitle('FD Basketball Night of Champions')).toBe('FD Basketball Night of Champions')
  })
})
