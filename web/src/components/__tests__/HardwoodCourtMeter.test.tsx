import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HardwoodCourtMeter } from '../HardwoodCourtMeter'

const meter = {
  enabled: true,
  goalCents: 1_000_000,
  raisedCents: 420_000,
  percent: 42,
  goalReached: false,
  updatedAt: '2026-07-08T09:00:00Z',
} as const

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('draws the proportional fill and exposes the raised amount and remaining funds', () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  const { container } = render(<HardwoodCourtMeter meter={meter} />)
  const bar = screen.getByRole('progressbar', { name: 'Fundraising goal progress' })
  expect(bar).toHaveAttribute('aria-valuemin', '0')
  expect(bar).toHaveAttribute('aria-valuemax', '100')
  expect(bar).toHaveAttribute('aria-valuenow', '42')
  expect(bar).toHaveAttribute('aria-valuetext', 'Raised $4,200 of $10,000')
  expect(bar.firstElementChild).toHaveStyle({ transform: 'scaleX(0.42)' })
  expect(container.querySelector('.host-meter-court-fill')).toHaveStyle({ clipPath: 'inset(0 58% 0 0)' })
  expect(container.querySelector('.host-meter--motion')).toBeNull()
  expect(container.querySelector('.host-meter--filled')).not.toBeNull()
  expect(screen.getByText('$5,800 remaining toward the host-year goal.')).toBeInTheDocument()
  expect(screen.getByText(/^Updated/)).toBeInTheDocument()
})

it('keeps the dollar headline visible and triggers the fill when scrolled into view', () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  let observerCallback: IntersectionObserverCallback | null = null
  const disconnect = vi.fn()
  class MockIntersectionObserver {
    constructor(cb: IntersectionObserverCallback) {
      observerCallback = cb
    }
    observe() {}
    unobserve() {}
    disconnect() { disconnect() }
  }
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0)
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())

  const { container } = render(<HardwoodCourtMeter meter={meter} />)
  expect(screen.getByRole('heading', { name: 'Raised $4,200 of $10,000' })).toBeInTheDocument()
  expect(container.querySelector('.host-meter--motion')).not.toBeNull()
  expect(container.querySelector('.host-meter--filled')).toBeNull()
  expect(screen.getByRole('progressbar').firstElementChild).toHaveStyle({ transform: 'scaleX(0)' })
  expect(container.querySelector('.host-meter-court-fill')).toHaveStyle({ clipPath: 'inset(0 100% 0 0)' })

  act(() => {
    observerCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
  })

  expect(disconnect).toHaveBeenCalledTimes(1)
  expect(container.querySelector('.host-meter--filled')).not.toBeNull()
  expect(screen.getByRole('progressbar').firstElementChild).toHaveStyle({ transform: 'scaleX(0.42)' })
  expect(container.querySelector('.host-meter-court-fill')).toHaveStyle({ clipPath: 'inset(0 58% 0 0)' })
})

it('falls back to filled after 1.5s if IntersectionObserver never fires', () => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  const disconnect = vi.fn()
  class SilentIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() { disconnect() }
  }
  vi.stubGlobal('IntersectionObserver', SilentIntersectionObserver)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0)
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())

  const { container } = render(<HardwoodCourtMeter meter={meter} />)
  expect(container.querySelector('.host-meter--filled')).toBeNull()

  act(() => {
    vi.advanceTimersByTime(1500)
  })

  expect(disconnect).toHaveBeenCalledTimes(1)
  expect(container.querySelector('.host-meter--filled')).not.toBeNull()
  vi.useRealTimers()
})

it('clamps an over-goal fill and keeps the actual total visible', () => {
  render(<HardwoodCourtMeter meter={{ ...meter, raisedCents: 1_200_000, percent: 120, goalReached: true }} />)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  expect(screen.getByRole('heading', { name: 'Raised $12,000 of $10,000' })).toBeInTheDocument()
  expect(screen.getByText('100%')).toBeInTheDocument()
  expect(screen.getByText('Goal reached')).toBeInTheDocument()
})

it('guards NaN percent and avoids showing 100% before goal is reached', () => {
  const { rerender } = render(<HardwoodCourtMeter meter={{ ...meter, percent: Number.NaN }} />)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  expect(screen.getByText('0%')).toBeInTheDocument()

  rerender(<HardwoodCourtMeter meter={{ ...meter, raisedCents: 998_000, percent: 99.8, goalReached: false }} />)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '99')
  expect(screen.getByText('99%')).toBeInTheDocument()
})
