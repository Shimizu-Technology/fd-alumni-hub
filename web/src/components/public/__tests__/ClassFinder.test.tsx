import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { staticChampionRecords } from '../../../lib/staticChampions'
import { ClassFinder } from '../ClassFinder'

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
})

function open(props: Partial<Parameters<typeof ClassFinder>[0]> = {}) {
  return render(<MemoryRouter><ClassFinder hostYear={2017} hostNote="Hosting in 2027" lastYear={2026} {...props} /></MemoryRouter>)
}
const decade = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const pick = (year: number) => fireEvent.click(screen.getByRole('button', { name: String(year) }))

it('opens on the host class and credits its shared title', () => {
  open()
  expect(screen.getByRole('heading', { name: 'Class of 2017' })).toBeInTheDocument()
  expect(screen.getByText('Hosting in 2027')).toBeInTheDocument()
  expect(screen.getByText('Won the title with 2016 over 2013, 58–56')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open the class page' })).toHaveAttribute('href', '/classes/17')
})

it('counts Gold and Platinum titles and says which they were', () => {
  open()
  decade('2000s')
  pick(2006)
  expect(screen.getByText('8-time champions', { selector: '.legacy-headline' })).toBeInTheDocument()
  decade('1980s')
  pick(1982)
  expect(screen.getByText('7-time champions', { selector: '.legacy-headline' })).toBeInTheDocument()
  decade('1990s')
  pick(1991)
  expect(screen.getByText('7-time champions', { selector: '.legacy-headline' })).toBeInTheDocument()
  expect(screen.getByText('5 main titles, Gold 2018, Platinum 2026')).toBeInTheDocument()
  expect(screen.getByText(/Won the Platinum title/)).toBeInTheDocument()
})

it('does not count a title twice when the live record spells its edition differently', () => {
  const live = staticChampionRecords().filter(({ year, bracket }) => year === 2024 && bracket === 'maroon')
    .map((record) => ({ ...record, id: 'api-2024', editionLabel: 'Maroon' }))
  open({ championRecords: live })
  expect(screen.getAllByText(/Won the title with 2016/)).toHaveLength(1)
})

it('gives a class with no title a banner and nothing invented', () => {
  open()
  decade('1960s')
  pick(1965)
  expect(screen.getByRole('heading', { name: 'Class of 1965' })).toBeInTheDocument()
  expect(screen.getByText(/This one is yours to hang/)).toBeInTheDocument()
})

it('leaves the class alone when only the decade changes', () => {
  open()
  decade('1990s')
  expect(screen.getByRole('heading', { name: 'Class of 2017' })).toBeInTheDocument()
})

it('reads out only the class a run of quick taps ends on', () => {
  vi.useFakeTimers()
  const { container } = open()
  const spoken = container.querySelector('.class-finder-grid > [role="status"]')!
  decade('2000s')
  for (const year of [2001, 2002, 2003, 2004, 2006]) pick(year)
  expect(spoken).toHaveTextContent('')
  act(() => { vi.advanceTimersByTime(700) })
  expect(spoken).toHaveTextContent('Class of 2006, 8-time champions')
})

it('remembers the class for the next visit', () => {
  open()
  decade('2000s')
  pick(2006)
  cleanup()
  open()
  expect(screen.getByRole('heading', { name: 'Class of 2006' })).toBeInTheDocument()
})

it('sends the class link on WhatsApp', () => {
  open({ hostYear: 2006 })
  const share = screen.getByRole<HTMLAnchorElement>('link', { name: 'Send on WhatsApp' })
  expect(share).toHaveAttribute('rel', 'noopener noreferrer')
  const text = new URL(share.href).searchParams.get('text')
  expect(text).toContain('FD Class of 2006, 8-time champions')
  expect(text).toContain(`${window.location.origin}/classes/06`)
})

it('says so when the device cannot draw the picture', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  open()
  fireEvent.click(screen.getByRole('button', { name: 'Save or share picture' }))
  await waitFor(() => expect(screen.getByText('Couldn’t make the picture on this device.')).toBeInTheDocument())
})
