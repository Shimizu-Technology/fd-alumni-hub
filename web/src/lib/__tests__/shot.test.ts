import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createShot } from '../shot'

let frames: FrameRequestCallback[] = []
let now = 0

beforeEach(() => {
  frames = []
  now = 0
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const context = new Proxy({ createImageData: () => ({ data: new Uint8ClampedArray(176 * 176 * 4) }) } as Record<string, unknown>, {
    get: (target, key: string) => (key in target ? target[key] : () => undefined),
    set: () => true,
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Runs the animation at 60 frames a second until it stops itself. */
function play(limit = 600) {
  let count = 0
  while (frames.length && count < limit) {
    now += 1000 / 60
    frames.shift()!(now)
    count += 1
  }
  return count
}

it('drops one ball through the net and then stops', () => {
  const scored = vi.fn()
  createShot(document.createElement('canvas'))!.shoot(0.2, scored)
  const count = play()
  expect(scored).toHaveBeenCalledTimes(1)
  expect(count).toBeGreaterThan(30)
  expect(count).toBeLessThan(240)
  expect(frames).toHaveLength(0)
})

it('keeps one ball in the air for quick taps and lands it for the last one', () => {
  const calls: number[] = []
  const shot = createShot(document.createElement('canvas'))!
  for (let tap = 1; tap <= 5; tap += 1) {
    shot.shoot(0.1 * tap, () => calls.push(tap))
    play(3)
  }
  play()
  expect(calls).toEqual([5])
})

it('works without a canvas', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  expect(createShot(document.createElement('canvas'))).toBeNull()
})
