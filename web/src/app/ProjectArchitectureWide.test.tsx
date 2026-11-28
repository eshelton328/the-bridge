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

// A wide diagram on a phone (f-008 R16): the shape of the-bridge's own model, a repository boundary of six layers
// over seven outer systems, with three arrows that skip a row, so the drawing is far wider than the window. Frames
// 227:2 and 229:2 draw it at full size from its left edge: the first view shows the boundary's parts, and the scroll
// hint and the legend follow the drawing.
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

const inside = ['web', 'routes', 'contract', 'services', 'shared', 'adapters']
const outside = ['push', 'herdr', 'claude', 'disk', 'github', 'linear', 'library']
const wide = {
  view: 'component',
  parts: [
    ...inside.map((id) => ({ id, name: id + '/', shape: 'service', ours: true, typeLine: 'Layer', boundary: 'b0' })),
    ...outside.map((id) => ({ id, name: id, shape: 'service', ours: false, typeLine: 'System' })),
  ],
  boundaries: [{ id: 'b0', label: 'example repository', kind: 'repository' }],
  arrows: [
    ...'web>routes routes>services routes>contract routes>shared services>adapters web>contract web>shared web>library'
      .split(' ')
      .map((a) => a.split('>')),
    ...outside.slice(0, 6).map((to) => ['adapters', to]),
  ].map(([from = '', to = '']) => ({ from, to, label: 'calls' })),
  stack: [],
}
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
  it("shows the boundary's parts in the first view at 390 px, with the hint and legend under the drawing", async () => {
    const projects = fakeProjectsServer(
      [{ slug: 'alpha', name: 'Alpha', purpose: 'Made up.', icon: null, pinned: false }],
      {
        architecture: {
          alpha: {
            scopes: [scope('@system', 'How the system works', null), scope('example', 'How example works', commit)],
            models: { example: wide },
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
    // The top row (web/) and the boundary's outline start inside the first view.
    const box = (selector: string) => body.querySelector(selector)?.getBoundingClientRect()
    expect(box('g[data-shape]')?.left).toBeLessThan(view.right)
    expect(box('rect')?.left).toBeGreaterThanOrEqual(view.left)
    expect(box('rect')?.left).toBeLessThan(view.left + 48)
    const hint = figure.getByText('Scroll sideways to see the whole diagram.')
    hint.element().scrollIntoView()
    await expect.element(hint).toBeVisible()
    await expect.element(figure.getByRole('list', { name: 'Legend' })).toBeVisible()
  })
})
