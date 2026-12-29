import { useLayoutEffect, useRef } from 'react'

/** Slides a sideways row of buttons so the chosen one is in view. The page itself never moves. */
export function useShownChip<T extends HTMLElement>(value: unknown, count: number) {
  const row = useRef<T>(null)
  useLayoutEffect(() => {
    const box = row.current
    const chosen = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!box || !chosen) return
    box.scrollLeft = chosen.offsetLeft - (box.clientWidth - chosen.offsetWidth) / 2
  }, [value, count])
  return row
}
