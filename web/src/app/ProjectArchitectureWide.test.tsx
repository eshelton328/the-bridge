import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { fakeInboxServer } from '../lib/fakeInboxServer.ts'
import { fakeProjectsServer } from '../lib/fakeProjectsServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { open } from './architectureLiveHelpers.ts'
import { servedBridgeModel } from './architectureServedModel.ts'

// A wide diagram on a phone (f-008 R16): the served model of the-bridge, a repository boundary of six layers over
// seven outer systems, with arrows that skip a row, so the drawing is far wider than the window. Frames 227:2 and
// 229:2 draw it at full size from its left edge: the first view shows the first part of each of the boundary's rows
// whole, and the scroll hint and the legend follow the drawing.
document.documentElement.classList.add('dark')
document.documentElement.dataset.pandaTheme = 'viewscreen'

answerLateServerReads()

afterEach(async () => {
  await unmountRendered()
  vi.unstubAllGlobals()
  queryClient.clear()
  resetAllStores()
  await setViewport(1512, 982)
})

const commit = 'a'.repeat(40)
const scope = (id: string, title: string, at: string | null) => ({
  scope: id,
  title,
  commit: at,
  generatedAt: at === null ? null : '2026-11-28T10:00:00.000Z',
  stale: false,
  running: false,
  failed: null,
})

describe('A wide diagram on a phone', () => {
  it('shows the first part of each boundary row whole in the first view at 390 px, with the hint and legend under it', async () => {
    const projects = fakeProjectsServer(
      [{ slug: 'alpha', name: 'Alpha', purpose: 'Made up.', icon: null, pinned: false }],
      {
        architecture: {
          alpha: {
            scopes: [scope('@system', 'How the system works', null), scope('example', 'How example works', commit)],
            models: { example: servedBridgeModel },
          },
        },
      },
    )
    const inbox = fakeInboxServer({ items: [] })
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const path = new URL(url, window.location.origin).pathname
      const answer = projects.handle(path, init) ?? inbox.handle(path, init)
      if (answer === undefined) throw new TypeError(`no stub for ${url}`)
      return answer
    })
    await open('/projects/alpha?tab=architecture&scope=example', 390, 844)
    const figure = page.getByRole('figure', { name: 'How example works' })
    await expect.element(figure).toBeInTheDocument()
    const body = figure.getByRole('group', { name: 'How example works' }).element()
    const view = body.getBoundingClientRect()
    expect(body.scrollWidth).toBeGreaterThan(3 * body.clientWidth)
    // The boundary's outline starts in the first view, and so does the first part of each of its rows, whole.
    const outline = body.querySelector('rect')?.getBoundingClientRect()
    if (outline === undefined) throw new Error('no boundary')
    expect(outline.left).toBeGreaterThanOrEqual(view.left)
    expect(outline.left).toBeLessThan(view.left + 48)
    const firsts = new Map<number, DOMRect>()
    for (const g of body.querySelectorAll('g[data-shape]')) {
      const r = g.getBoundingClientRect()
      if (r.top < outline.top || r.bottom > outline.bottom) continue
      const was = firsts.get(Math.round(r.top))
      if (was === undefined || r.left < was.left) firsts.set(Math.round(r.top), r)
    }
    expect(firsts.size).toBe(4)
    for (const r of firsts.values()) expect([r.left >= view.left, r.right <= view.right]).toEqual([true, true])
    const hint = figure.getByText('Scroll sideways to see the whole diagram.')
    hint.element().scrollIntoView()
    await expect.element(hint).toBeVisible()
    await expect.element(figure.getByRole('list', { name: 'Legend' })).toBeVisible()
  })
})
