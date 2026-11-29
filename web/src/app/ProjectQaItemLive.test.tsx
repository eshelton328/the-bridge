import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { NotFound } from '../errors/NotFound.tsx'
import { clearReports, getReports } from '../errors/reporter.ts'
import { RouteError } from '../errors/RouteError.tsx'
import { fakeInboxServer } from '../lib/fakeInboxServer.ts'
import { fakeProjectsServer } from '../lib/fakeProjectsServer.ts'
import { errorAnswer } from '../lib/fakeTranscriptServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { testRender, unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { withInboxFeed } from './inboxLiveHelpers.ts'
import { routeTree } from './routeTree.gen.ts'

// A live QA item's page (d-135, NCC-191; the live slice) with the contract-checked fakes only: `?tab=qa&qa=<issue>`
// shows the item's title, its steps and its review threads, and Back to QA opens the QA tab.
document.documentElement.classList.add('dark')
document.documentElement.dataset.pandaTheme = 'viewscreen'

answerLateServerReads()

afterEach(async () => {
  await unmountRendered()
  vi.unstubAllGlobals()
  queryClient.clear()
  clearReports()
  resetAllStores()
  await setViewport(1512, 982)
})

/** A QA item of the contract: its issue, title, group, repository, PR, status and worktree. */
const item = (
  issue: string,
  title: string,
  phase: string,
  repository: string | null,
  pr: number | null,
  status: string,
  worktree: string,
) => ({
  issue,
  title,
  phase,
  repository,
  pr,
  status,
  worktree,
  comments: 2,
  askedAt: '2026-11-27T10:00:00.000Z',
  issueUrl: `https://linear.app/example/issue/${issue}`,
  launch: { url: null, blocked: null },
})
const items = [
  item('NCC-7', 'Add the QA tab', 'beforeMerge', 'example-app', 607, 'waiting', 'stopped'),
  item('NCC-3', 'Fix the composer glide', 'afterMerge', null, null, 'changesRequested', 'servedApp'),
]

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const comment = (n: number, text: string) => ({
  id: id(n),
  author: { kind: 'agent', name: 'Agent' },
  at: '2026-11-27T10:00:00.000Z',
  text,
  attachments: [],
})
/** NCC-7's page: two steps and two threads, the first with a reply. */
const detail = {
  item: items[0],
  steps: ['Open the QA tab.', 'Tap a row.'],
  method: null,
  owner: null,
  threads: [
    { anchor: null, comments: [comment(1, 'A scroll opens the menu.'), comment(2, 'Fixed in 3f2a1c9.')] },
    { anchor: null, comments: [comment(3, 'The button is hard to hit.')] },
  ],
  drafts: [],
}
/** NCC-3's page: no steps, and one comment with a table and a code span. */
const bare = {
  ...detail,
  item: items[1],
  steps: [],
  threads: [
    { anchor: null, comments: [comment(4, '| Page | Tap |\n| -- | -- |\n| /inbox | 94 |\n\nRun `pnpm verify`.')] },
  ],
}

/** The fakes as the page's fetch: Alpha with two QA items and an empty Inbox. */
function withServer() {
  const projects = fakeProjectsServer(
    [{ slug: 'alpha', name: 'Alpha', purpose: 'Made up.', icon: null, pinned: false }],
    { qa: { alpha: items }, qaItems: { alpha: [detail, bare] } },
  )
  const inbox = fakeInboxServer({ items: [] })
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const path = new URL(url, window.location.origin).pathname
    const answer = projects.handle(path, init) ?? inbox.handle(path, init)
    if (answer === undefined) throw new TypeError(`no stub for ${url}`)
    return answer
  })
  return projects
}

async function open(path: string, width = 1440, height = 900) {
  await setViewport(width, height)
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultNotFoundComponent: NotFound,
    defaultErrorComponent: RouteError,
  })
  onTestFinished((await testRender(withInboxFeed(<RouterProvider router={router} />))).unmount)
  return router
}

describe("A QA item's page (d-135)", () => {
  for (const [width, height] of [
    [1440, 900],
    [1024, 1366],
    [390, 844],
  ] as const) {
    it(`shows the title, the steps and the threads, and Back to QA opens the tab at ${String(width)} px`, async () => {
      const projects = withServer()
      const router = await open('/projects/alpha?tab=qa&qa=NCC-7', width, height)
      await expect.element(page.getByRole('heading', { name: 'Add the QA tab' })).toBeVisible()
      await expect.element(page.getByText('NCC-7 · example-app#607 · Waiting · Stopped', { exact: true })).toBeVisible()
      const steps = page.getByRole('region', { name: 'What to check' }).getByRole('listitem')
      expect(steps.elements().map((s) => s.textContent)).toEqual(['Open the QA tab.', 'Tap a row.'])
      const review = page.getByRole('list', { name: 'Review' })
      for (const text of ['A scroll opens the menu.', 'Fixed in 3f2a1c9.', 'The button is hard to hit.'])
        await expect.element(review.getByText(text)).toBeVisible()
      expect(projects.calls('qaItem').map((r) => r.path)).toEqual(['/api/projects/alpha/qa/NCC-7'])
      await userEvent.click(page.getByRole('button', { name: 'Back to QA' }))
      await expect.poll(() => router.state.location.search).toEqual({ tab: 'qa' })
      await expect.element(page.getByRole('list', { name: 'Before merge' }).getByText('Add the QA tab')).toBeVisible()
      expect(getReports()).toEqual([])
    })
  }

  it("says there are no steps and draws a comment's Markdown (NCC-223, NCC-224)", async () => {
    withServer()
    await open('/projects/alpha?tab=qa&qa=NCC-3', 390, 844)
    await expect.element(page.getByRole('region', { name: 'What to check' }).getByText('No steps yet')).toBeVisible()
    const review = page.getByRole('list', { name: 'Review' })
    await expect.element(review.getByRole('table')).toBeVisible()
    expect(review.getByText('pnpm verify', { exact: true }).element().tagName).toBe('CODE')
    expect(review.element().textContent).not.toContain('|')
  })

  it('drops an issue key the contract refuses and shows the QA tab, with no item read', async () => {
    const projects = withServer()
    await open('/projects/alpha?tab=qa&qa=stop')
    // `qa` the search refuses is dropped, so the QA tab shows.
    await expect.element(page.getByRole('list', { name: 'Before merge' })).toBeVisible()
    expect(projects.calls('qaItem')).toEqual([])
  })

  it('says an issue the server does not list is not found', async () => {
    withServer()
    await open('/projects/alpha?tab=qa&qa=NCC-99')
    await expect.element(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  })

  it('says the item was not read when Linear is not there (503)', async () => {
    const projects = withServer()
    projects.answerNext('qaItem', () =>
      errorAnswer({ kind: 'linear-unavailable', message: 'Linear does not answer', requestId: 'r-503' }, 503),
    )
    await open('/projects/alpha?tab=qa&qa=NCC-7')
    await expect.element(page.getByRole('status')).toHaveTextContent('QA item not read — the server answered 503')
    expect(getReports().map((r) => r.error.message)).toContain(
      'A projects request missed: qaItem linear-unavailable 503',
    )
  })

  it('shows the miss on the QA tab when the address names another tab (Codex review of #646)', async () => {
    const projects = withServer()
    projects.answerNext('qaItem', () =>
      errorAnswer({ kind: 'linear-unavailable', message: 'Linear does not answer', requestId: 'r-503' }, 503),
    )
    await open('/projects/alpha?tab=repositories&qa=NCC-7')
    await expect.element(page.getByRole('tab', { name: 'QA', selected: true })).toBeVisible()
    await expect.element(page.getByRole('status')).toHaveTextContent('QA item not read — the server answered 503')
  })
})
