// Whether a tablet's repository cards have the room of the desktop row: the
// Repositories list as wide as `shell.detailWide` (1024 px). An iPad in
// landscape (T02b, 1133 px, a list 1069 wide) draws five stat tiles and Open
// PRs beside CI jobs, with Context drift under both; an iPad in portrait (T02,
// and a 1024 px iPad Pro at 960) draws four tiles and one column. The width
// decides it, not the orientation, as the frame renders at 1133 x 1900.
import { useCallback, useState, useSyncExternalStore } from 'react'
import { token } from '../../../../styled-system/tokens/index.js'

/** The list width, in px, from which a tablet's cards take the desktop's row. */
export const wideCardsFrom = Number.parseFloat(token('sizes.shell.detailWide'))

/**
 * The width of `el`'s content box, the box a ResizeObserver's `contentRect` gives: its computed CSS width, less its
 * borders and padding under `border-box`. Unrounded (`clientWidth` rounds to a whole pixel), and with no transform
 * (`getBoundingClientRect()` scales it, as the design canvas scales its boards).
 */
function contentWidth(el: HTMLElement): number {
  const style = getComputedStyle(el)
  const px = (value: string) => Number.parseFloat(value) || 0
  const width = px(style.width)
  if (style.boxSizing !== 'border-box') return width
  return width - px(style.borderLeftWidth) - px(style.borderRightWidth) - px(style.paddingLeft) - px(style.paddingRight)
}

/**
 * Gives a ref to put on the list and whether it is as wide as `shell.detailWide`. The ref's update renders in the
 * commit that adds the list, before the paint, and that render reads the width, so the first paint draws the right
 * row (NCC-219: when only the observer's note set it, an iPad in landscape painted one frame of the narrow cards,
 * then the wide row). The observer's notes read the same width again, with the same threshold.
 */
export function useWideCards(): [(el: HTMLElement | null) => void, boolean] {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const subscribe = useCallback(
    (changed: () => void) => {
      if (el === null) return () => undefined
      const sizes = new ResizeObserver(changed)
      sizes.observe(el)
      return () => {
        sizes.disconnect()
      }
    },
    [el],
  )
  const wide = useSyncExternalStore(
    subscribe,
    () => el !== null && contentWidth(el) >= wideCardsFrom,
    () => false,
  )
  return [setEl, wide]
}
