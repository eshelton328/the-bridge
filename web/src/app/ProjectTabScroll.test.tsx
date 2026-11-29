import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { NotFound } from '../errors/NotFound.tsx'
import { RouteError } from '../errors/RouteError.tsx'
import { fakeInboxServer } from '../lib/fakeInboxServer.ts'
import { fakeIdeaDetail, fakeProjectsServer } from '../lib/fakeProjectsServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { testRender, unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { withInboxFeed } from './inboxLiveHelpers.ts'
import { routeTree } from './routeTree.gen.ts'

// NCC-206: on the phone the project tab row scrolls, and the selected tab stays in view when the page opens on a
// tab past the row's edge and when the owner picks another tab (frame M06 draws QA at the row's end).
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

const ideaId = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'
const idea = {
  id: ideaId,
  title: 'Sample idea',
  summary: 'Made up.',
  tags: [],
  kind: 'idea',
  state: 'open',
  updated: '2026-11-25T10:00:00.000Z',
}

function withServer() {
  const projects = fakeProjectsServer(
    [{ slug: 'alpha', name: 'Alpha', purpose: 'Made up.', icon: null, pinned: false }],
    {
      qa: { alpha: [] },
      ideas: { alpha: [fakeIdeaDetail(idea, '# Sample idea\n\nMade up.\n', `ideas/${ideaId}.md`)] },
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
}

async function open(path: string) {
  await setViewport(390, 844)
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultNotFoundComponent: NotFound,
    defaultErrorComponent: RouteError,
  })
  onTestFinished((await testRender(withInboxFeed(<RouterProvider router={router} />))).unmount)
}

/** Whether the tab named `name` is selected and sits whole inside its tab list's visible box (the list scrolls). */
function tabInView(name: string): boolean {
  const tab = page.getByRole('tab', { name }).element()
  const row = tab.closest('[role="tablist"]')
  if (row === null || tab.getAttribute('aria-selected') !== 'true') return false
  const t = tab.getBoundingClientRect()
  const r = row.getBoundingClientRect()
  return t.left >= r.left - 0.5 && t.right <= r.right + 0.5
}

function press(name: string) {
  const tab = page.getByRole('tab', { name }).element()
  if (!(tab instanceof HTMLElement)) throw new TypeError(`no tab ${name}`)
  tab.click()
}

describe('The project tab row on the phone (NCC-206)', () => {
  // Every tab, as the row's scroll is not the QA tab's own: Overview is the page with no `?tab=`.
  for (const [tab, name] of [
    [null, 'Overview'],
    ['repositories', 'Repositories'],
    ['architecture', 'Architecture'],
    ['qa', 'QA'],
    ['ideas', 'Ideas'],
  ] as const) {
    it(`shows the selected ${name} tab whole when the page opens on it`, async () => {
      withServer()
      await open(tab === null ? '/projects/alpha' : `/projects/alpha?tab=${tab}`)
      await expect.element(page.getByRole('tab', { name, selected: true })).toBeInTheDocument()
      await expect.poll(() => tabInView(name)).toBe(true)
    })
  }

  it('shows the Ideas tab whole again after Back to Ideas from an idea', async () => {
    withServer()
    await open(`/projects/alpha?tab=ideas&idea=${ideaId}`)
    await userEvent.click(page.getByRole('button', { name: 'Back to Ideas' }))
    await expect.element(page.getByRole('tab', { name: 'Ideas', selected: true })).toBeInTheDocument()
    await expect.poll(() => tabInView('Ideas')).toBe(true)
  })

  it('scrolls each newly selected tab into view', async () => {
    withServer()
    await open('/projects/alpha')
    await expect.element(page.getByRole('tab', { name: 'Overview', selected: true })).toBeInTheDocument()
    // A DOM click, as a tap on a part-hidden tab is: Playwright's click would scroll the tab into view itself.
    press('Ideas')
    await expect.poll(() => tabInView('Ideas')).toBe(true)
    press('Overview')
    await expect.poll(() => tabInView('Overview')).toBe(true)
  })
})
