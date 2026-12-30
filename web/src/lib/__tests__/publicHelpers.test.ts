import { describe, expect, it } from 'vitest'
import { isRealArticleImage, namesClass, pressStories } from '../articles'
import { publicNote, tidyFeat } from '../classLegacy'
import { eventTitle, fundraiserDateStamp, plannedFor, venueName } from '../fundraisers'
import { longTournamentWindow } from '../games'
import { plainStats, publicStatusNote } from '../gameView'
import { isFlyer, isHomeTagged, isRealPhoto, pagePhoto, photoNotes } from '../photos'
import type { Article, MediaAsset } from '../types'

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
    expect(softenShoutedTitle('’02/’04 CAPTURES 4TH FD ALUMNI CROWN')).toBe('’02/’04 Captures 4th FD Alumni Crown')
    expect(softenShoutedTitle('SAN JOSÉ WINS TITLE')).toBe('San José Wins Title')
    expect(softenShoutedTitle('FD Basketball Night of Champions')).toBe('FD Basketball Night of Champions')
  })
})

describe('stories', () => {
  const story = (title: string, tournamentYear: number, excerpt: string | null = null, url = 'https://www.guamsportsnetwork.com/story') => ({ id: title, title, excerpt, tournamentYear, publishedAt: null, url } as Article)

  it('leaves old ticket listings out of the news', () => {
    const listing = story('Season Pass', 2026, null, 'https://events.guamtime.net/event/season-pass')
    expect(pressStories([listing, story('A win', 2026)]).map(({ title }) => title)).toEqual(['A win'])
  })

  it('shows the paper’s own headline, not the reworded one', () => {
    const [shown] = pressStories([{ ...story('FD Alumni Tournament finals broadcast', 2018), url: 'https://www.guamsportsnetwork.com/2018/live-video-fd-alumni-tournament-finals/' } as Article])
    expect(shown.title).toBe('2002/04 REPEAT AS FD ALUMNI CHAMPIONS')
    expect(namesClass(shown, '04', 2004)).toBe(true)
  })

  it('knows when a story names a class', () => {
    expect(namesClass(story("CLASS OF '91 MAKES FD ALUMNI HOOPS HISTORY", 2026), '91', 1991)).toBe(true)
    expect(namesClass(story('Class of 2002/04 reclaims the title', 2022), '04', 2004)).toBe(true)
    expect(namesClass(story('Estella wins it', 2017, 'The combined Class of 02/04 had to go through 2006.'), '02', 2002)).toBe(true)
    expect(namesClass(story('2006 KNOCKS OUT 2010', 2013), '10', 2010)).toBe(true)
    expect(namesClass(story('2006 to square off with 2002/4', 2017), '04', 2004)).toBe(true)
  })

  it('reads 430-5 and 4:30/5 as the team, never as 2005, and leaves a tip-off time alone', () => {
    const named = (title: string) => [['90', 1990], ['93', 1993], ['94', 1994], ['95', 1995], ['05', 2005], ['30', 1930]].filter(([key, year]) => namesClass(story(title, 2018), String(key), Number(year))).map(([key]) => key)
    for (const name of ['430-5', '4:30/5']) expect(named(`${name} wins`)).toEqual(['90', '93', '94', '95'])
    for (const time of ['4:30-5', '4:30/5 p.m.', '4:30-5pm', '4:30/5 PM', '4:30/5am', '4:30/5:30 p.m.', '4:30/5:30', '4:30/5\u00a0p.m.', '4:30/5  p.m.']) expect(named(`Doors open ${time}`)).toEqual([])
    expect(named('4:30/5 among finalists')).toEqual(['90', '93', '94', '95'])
  })

  it('reads 4:30/5 with points beside it as the team’s score, and two tip-off times as times', () => {
    const named = (title: string) => [['90', 1990], ['95', 1995], ['87', 1987], ['89', 1989], ['05', 2005], ['72', 1972], ['30', 1930]].filter(([key, year]) => namesClass(story(title, 2018), String(key), Number(year))).map(([key]) => key)
    for (const title of ['Final 4:30/5:72, AD7:68', 'Final: AD7:49 – 4:30/5:55', 'Final 4:30/5:55, AD7:49']) expect(named(title)).toEqual(['90', '95', '87'])
    for (const title of ['Semis: 4:30/5:101', '4:30/5:55 vs. 02/04:51', '4:30/5:55, 12 Pack:51', '’02/’04:51, 4:30/5:55']) expect(named(title)).toEqual(['90', '95'])
    expect(named('4:30/5:55, 1989:37')).toEqual(['90', '95', '89'])
    for (const title of ['Doors 4:30/5:30', 'Doors 4:30/5:30, tip-off 6:00', 'Doors 4:30/5:30, finals at 6:00 p.m.', 'Games 4:30/5:30/6:30', 'Doors 4:30/5:55 p.m.', '4:30/5:30 and 7:15']) expect(named(title)).toEqual([])
  })

  it('takes am or pm for a time only as a whole word after one', () => {
    for (const title of ['MMX among finalists', 'MMX amazes the gym']) expect(namesClass(story(title, 2013), '10', 2010)).toBe(true)
    expect(namesClass(story('AD7 amazes the gym', 2013), '87', 1987)).toBe(true)
    expect(namesClass(story('Final: AD7:42, 1989:37', 2013), '87', 1987)).toBe(true)
  })

  it('does not take a tournament year, a date or a score for a class', () => {
    expect(namesClass(story("YOUTH PREVAILS: '25 SNAGS FIRST ALUMNI CROWN", 2026), '91', 1991)).toBe(false)
    expect(namesClass(story('2016 FD Alumni Tournament opens', 2016), '16', 2016)).toBe(false)
    expect(namesClass(story('Finals recap', 2018, 'A 91-88 thriller on July 16.'), '91', 1991)).toBe(false)
    expect(namesClass(story('Finals recap', 2018, 'A 91-88 thriller on July 16.'), '16', 2016)).toBe(false)
    expect(namesClass(story('2012 slips past ’79-’80', 2012, 'Class of 2012 slipped by class of ’79 and ‘80, 55-54 with 22 seconds left.'), '55', 1955)).toBe(false)
    expect(namesClass(story('2012 slips past ’79-’80', 2012), '80', 1980)).toBe(true)
    expect(namesClass(story('8-time champs taken down', 2022, 'Rematch of 2021 title game'), '21', 2021)).toBe(false)
    expect(namesClass(story('Back in action', 2021, 'The pandemic closed its doors in 2020, and it returned.'), '20', 2020)).toBe(false)
  })
})

describe('plain words for visitors', () => {
  it('splits a fundraiser’s name from who it was with', () => {
    expect(eventTitle('Two Pints, One Purpose — Antigu Brewery × FDMS ’17')).toEqual({ name: 'Two Pints, One Purpose', partner: 'Antigu Brewery × FDMS ’17' })
    expect(eventTitle('Golf Tournament 2027')).toEqual({ name: 'Golf Tournament 2027', partner: null })
  })

  it('keeps how a record was checked out of its note', () => {
    expect(publicNote({ status: 'completed', runnerUpLabel: 'Class of 2010', notes: 'Class of 2006 won while hosting; verified via KUAM News broadcast (2016-07-18).' })).toBe('Class of 2006 won while hosting.')
    expect(publicNote({ status: 'completed', runnerUpLabel: null, notes: 'Confirmed via tournament coordinator archive; runner-up unrecorded.' })).toBe('Runner-up not on record.')
    expect(publicNote({ status: 'completed', runnerUpLabel: 'Class of 2005', notes: null })).toBeNull()
  })

  it('writes the dates out in full', () => {
    expect(longTournamentWindow({ startDate: '2027-06-25', endDate: '2027-07-16' })).toBe('June 25 to July 16, 2027')
  })
})

describe('organizer shorthand', () => {
  it('leaves reminders about a missing score out of a game note', () => {
    expect(publicStatusNote('OT championship win; exact score in full video')).toBe('Overtime championship win')
    expect(publicStatusNote('Class of 1979/80 won the shootout 4–2.')).toBe('Class of 1979/80 won the shootout 4–2.')
    expect(publicStatusNote(null)).toBeNull()
  })

  it('writes player notes as sentences', () => {
    expect(tidyFeat('Luis Cruz (11 pts), Patrick Lujan (two 3PM); first class to win all 3 divisions & in 4 decades'))
      .toBe('Luis Cruz (11 points), Patrick Lujan (two threes). First class to win all three divisions, and the first with titles in four decades')
  })

  it('spells out box-score shorthand', () => {
    expect(plainStats('John Baza (23 pts, 4/7 3PT), Michael Sakazaki (11 pts, 8 reb, 5 ast, 4 stl)'))
      .toBe('John Baza (23 points, 4 of 7 threes), Michael Sakazaki (11 points, 8 rebounds, 5 assists, 4 steals)')
    expect(plainStats('35 pts, 16 reb, 11-11 inside the arc')).toBe('35 points, 16 rebounds, 11 of 11 inside the arc')
  })

  it('spells out halves and threes', () => {
    expect(plainStats('Christian Leon Guerrero 20 pts in 1st half, six 3s')).toBe('Christian Leon Guerrero 20 points in the first half, six threes')
    expect(plainStats('Frankie Perez (26 pts, three 2nd-half 3s)')).toBe('Frankie Perez (26 points, three second-half threes)')
  })

  it('says a place is not set, never "(TBA)"', () => {
    expect(venueName('Guam Golf Course (TBA)')).toBe('Course to be announced')
    expect(venueName('Antigu Brewery, Hagåtña')).toBe('Antigu Brewery, Hagåtña')
    expect(plannedFor('December 2026 · Design & Drop TBA')).toBe('December 2026')
  })
})

describe('photo notes', () => {
  it('gives each page its own picture, none of them on the home page', () => {
    const pages = ['tickets', 'today', 'schedule', 'bracket', 'teams', 'standings', 'sponsors', 'info', 'missing'] as const
    const urls = pages.map((page) => pagePhoto(page)?.url)
    expect(urls.every(Boolean)).toBe(true)
    expect(new Set(urls).size).toBe(pages.length)
    expect(photoNotes.filter((note) => note.page && (note.pick || note.hero))).toEqual([])
  })

  it('shows posters as flyers, and logos nowhere', () => {
    const asset = (url: string) => ({ title: 'Image', imageUrl: url, mediaType: 'photo' }) as MediaAsset
    const flyer = photoNotes.find((note) => note.kind === 'flyer')!
    const logo = photoNotes.find((note) => note.kind === 'graphic')!
    expect([isFlyer(asset(flyer.url)), isRealPhoto(asset(flyer.url))]).toEqual([true, false])
    expect([isFlyer(asset(logo.url)), isRealPhoto(asset(logo.url))]).toEqual([false, false])
  })
})

it('leaves out a story whose page is gone and corrects a wrong import date', () => {
  const story = (url: string, publishedAt: string) => ({ id: url, url, title: 'A story', publishedAt }) as Article
  const top10 = 'https://www.guampdn.com/sports/top-10-sports-stories-of-2025-geckos-football-gets-1/article_0b1e68aa-8654-470a-8e12-a44274c6561d.html'
  const shown = pressStories([
    story('https://www.guamsportsnetwork.com/2022/0204-reclaims-fd-alumni-hoops-reign/', '2022-07-15'),
    story(top10, '2025-12-19'),
    story('https://www.guamsportsnetwork.com/2022/02-04-reclaims-fd-alumni-hoops-reign/', '2022-07-15'),
  ])
  expect(shown.map(({ publishedAt }) => publishedAt?.slice(0, 10))).toEqual(['2025-12-29', '2022-07-15'])
})
