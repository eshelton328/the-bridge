// useWideCards draws the right row in the first paint (NCC-219). Chromium
// sends a ResizeObserver's first note in the rendering step of the first
// frame after it observes, before that frame's paint, so this file's
// observer, made when the list is in the page, reads what that paint draws.
// When only the hook's own observer set the row, its update rendered in a
// later task, and that paint drew the narrow cards.
import { composeStories } from '@storybook/react-vite'
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import preview from '../../../../.storybook/preview.ts'
import { afterRendering } from '../../../lib/rendering.ts'
import { useWideCards, wideCardsFrom } from '../blocks/useWideCards.ts'
import * as stories from './ProjectsScreen.stories.tsx'

const { ProjectRepositoriesTabletWide } = composeStories(stories, preview)

let mounted: { root: Root; host: HTMLElement } | undefined
function unmount() {
  mounted?.root.unmount()
  mounted?.host.remove()
  mounted = undefined
}
afterEach(unmount)

/**
 * Mounts `node` in a host `width` wide (scaled by `scale`, as the design canvas scales a board) and resolves `read(el)` in the first ResizeObserver note on the first
 * element that matches `selector`: the state that the first paint of that element draws.
 */
function atFirstPaint<T>(
  node: ReactNode,
  selector: string,
  read: (el: Element) => T,
  width?: string,
  scale?: number,
): Promise<T> {
  const host = document.createElement('div')
  if (width !== undefined) host.style.width = width
  if (scale !== undefined) host.style.transform = `scale(${String(scale)})`
  document.body.append(host)
  return new Promise<T>((resolve) => {
    const added = new MutationObserver(() => {
      const el = host.querySelector(selector)
      if (el === null) return
      added.disconnect()
      const sizes = new ResizeObserver(() => {
        sizes.disconnect()
        resolve(read(el))
      })
      sizes.observe(el)
    })
    added.observe(host, { childList: true, subtree: true })
    const root = createRoot(host)
    mounted = { root, host }
    root.render(node)
  })
}

const ciRunTimes = (host: Element) =>
  [...host.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === 'CI run time').length

it('paints the wide row of an iPad in landscape (T02b) in the first frame of the list', async () => {
  await page.viewport(1133, 1900)
  const atPaint = await atFirstPaint(<ProjectRepositoriesTabletWide />, '[aria-label="Repositories"]', (list) =>
    ciRunTimes(list),
  )
  expect(atPaint).toBe(2)
})

function Probe() {
  const [ref, wide] = useWideCards()
  return <section ref={ref} data-wide={String(wide)} />
}

it('takes the same side of shell.detailWide at the first paint and after the observer, at the exact width', async () => {
  for (const [width, wide] of [
    [wideCardsFrom, 'true'],
    [wideCardsFrom - 0.5, 'false'],
    [wideCardsFrom + 0.5, 'true'],
  ] as const) {
    const px = `${String(width)}px`
    const atPaint = await atFirstPaint(<Probe />, 'section', (el) => el.getAttribute('data-wide'), px)
    expect(atPaint, px).toBe(wide)
    await afterRendering()
    expect(mounted?.host.querySelector('section')?.getAttribute('data-wide'), px).toBe(wide)
    unmount()
  }
})

it('reads the list width before a transform, so a board the design canvas scales to 50% keeps the wide row', async () => {
  const px = `${String(wideCardsFrom + 45)}px`
  const atPaint = await atFirstPaint(<Probe />, 'section', (el) => el.getAttribute('data-wide'), px, 0.5)
  expect(atPaint).toBe('true')
  await afterRendering()
  expect(mounted?.host.querySelector('section')?.getAttribute('data-wide')).toBe('true')
})
