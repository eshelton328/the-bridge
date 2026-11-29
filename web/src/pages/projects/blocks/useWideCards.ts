// Whether a tablet's repository cards have the room of the desktop row: the
// Repositories list as wide as `shell.detailWide` (1024 px). An iPad in
// landscape (T02b, 1133 px, a list 1069 wide) draws five stat tiles and Open
// PRs beside CI jobs, with Context drift under both; an iPad in portrait (T02,
// and a 1024 px iPad Pro at 960) draws four tiles and one column. The width
// decides it, not the orientation, as the frame renders at 1133 x 1900.
import { useLayoutEffect, useState } from 'react'
import { token } from '../../../../styled-system/tokens/index.js'

const wideFrom = Number.parseFloat(token('sizes.shell.detailWide'))

/** Gives a ref to put on the list and whether it is as wide as `shell.detailWide`. */
export function useWideCards(): [(el: HTMLElement | null) => void, boolean] {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [wide, setWide] = useState(false)
  useLayoutEffect(() => {
    if (el === null) return
    // The observer reports the list's first size as soon as it watches it.
    const sizes = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setWide(entry.contentRect.width >= wideFrom)
    })
    sizes.observe(el)
    return () => {
      sizes.disconnect()
    }
  }, [el])
  return [setEl, wide]
}
