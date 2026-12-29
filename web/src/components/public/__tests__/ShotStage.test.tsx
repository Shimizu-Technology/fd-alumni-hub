import { act, cleanup, render } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import * as motion from '../../../hooks/useMotionOk'
import { classLegacy, mergeChampionRecords } from '../../../lib/classLegacy'
import * as shot from '../../../lib/shot'
import { ShotStage, type ShotHandle } from '../ShotStage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('hangs the banner when motion is turned off with the ball still in the air', () => {
  const records = mergeChampionRecords()
  const moving = vi.spyOn(motion, 'useMotionOk').mockReturnValue(true)
  vi.spyOn(shot, 'createShot').mockReturnValue({ shoot: vi.fn(), warm: vi.fn(), resize: vi.fn(), destroy: vi.fn() })
  const stage = createRef<ShotHandle>()
  const show = (year: number) => <ShotStage ref={stage} legacy={classLegacy(year, records)} />
  const { container, rerender } = render(show(2017))
  act(() => stage.current!.shoot(classLegacy(2006, records), 0.5))
  rerender(show(2006))
  expect(container.querySelector('.stage-banner')).toHaveClass('is-up')
  moving.mockReturnValue(false)
  rerender(show(2006))
  expect(container.querySelector('.stage-banner')).not.toHaveClass('is-up')
  expect(container.querySelector('.stage-banner')).toHaveTextContent('2006')
})
