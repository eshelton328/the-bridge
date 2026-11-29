import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { fakeInboxServer } from '../lib/fakeInboxServer.ts'
import { fakeProjectsServer } from '../lib/fakeProjectsServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { testRender, unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { brainItem, withInboxFeed } from './inboxLiveHelpers.ts'
import { routeTree } from './routeTree.gen.ts'

// NCC-208: on a live project's page an Overview Inbox row opens its item on the Inbox page, and a Repositories Open
// PR row opens the PR on GitHub in a new tab. The frames draw no chevron on these rows, so the rows only press.
document.documentElement.classList.add('dark')
document.documentElement.dataset.pandaTheme = 'viewscreen'

answerLateServerReads()

afterEach(async () => {
  await unmountRendered()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  queryClient.clear()
  resetAllStores()
  await setViewport(1512, 982)
})

const request = { ...brainItem(1, 'Sample request of Alpha', 60), project: 'alpha' }
const prUrl = 'https://github.com/example-owner/example-app/pull/41'

function withServer() {
  const projects = fakeProjectsServer(
    [{ slug: 'alpha', name: 'Alpha', purpose: 'Made up.', icon: null, pinned: false }],
    {
      repositories: {
        alpha: [
          {
            id: 'example-app',
            role: 'The app',
            github: { owner: 'example-owner', name: 'example-app' },
            visibility: 'public',
            release: null,
            openPulls: 1,
            worktrees: 1,
            unread: [],
          },
        ],
      },
      queues: {
        alpha: {
          inProgress: [
            {
              repository: 'example-app',
              number: 41,
              title: 'Keep the header on one line',
              url: prUrl,
              branch: 'b-41',
              status: 'inReview',
              updatedAt: '2026-11-21T10:00:00.000Z',
            },
          ],
          unread: [],
        },
      },
    },
  )
  const inbox = fakeInboxServer({ items: [request] })
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const path = new URL(url, window.location.origin).pathname
    const answer = projects.handle(path, init) ?? inbox.handle(path, init)
    if (answer === undefined) throw new TypeError(`no stub for ${url}`)
    return answer
  })
  return inbox
}

async function open(path: string, width: number, height: number) {
  await setViewport(width, height)
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [path] }) })
  onTestFinished((await testRender(withInboxFeed(<RouterProvider router={router} />))).unmount)
  return router
}

describe("A live project's rows open their target (NCC-208)", () => {
  for (const [width, height] of [
    [1440, 900],
    [1024, 1366],
    [390, 844],
  ] as const) {
    it(`opens an Overview Inbox row's item on the Inbox page at ${String(width)} px`, async () => {
      const inbox = withServer()
      const router = await open('/projects/alpha', width, height)
      const row = page.getByRole('region', { name: 'Inbox' }).getByRole('button', { name: /Sample request of Alpha/ })
      await expect.element(row).toBeVisible()
      await userEvent.click(row)
      await expect.poll(() => router.state.location.pathname).toBe('/inbox')
      await expect.poll(() => inbox.calls('detail').map((r) => r.path)).toContain(`/api/inbox/${request.id}`)
      // The page opens the row, then drops `item` from the address, so Back and a reload show the list.
      await expect.poll(() => router.state.location.search).toEqual({})
    })

    it(`opens the item over a kept Inbox search that hides it at ${String(width)} px`, async () => {
      withServer()
      const router = await open('/inbox', width, height)
      const searchbox = page.getByRole('searchbox', { name: 'Search the inbox' })
      await userEvent.fill(searchbox, 'no row has these words')
      await router.navigate({ to: '/projects/$slug', params: { slug: 'alpha' } })
      const row = page.getByRole('region', { name: 'Inbox' }).getByRole('button', { name: /Sample request of Alpha/ })
      await userEvent.click(row)
      await expect.poll(() => router.state.location.pathname).toBe('/inbox')
      await expect.element(page.getByRole('heading', { level: 1 }).last()).toHaveTextContent('Sample request of Alpha')
    })

    it(`opens an Open PR row's PR on GitHub in a new tab at ${String(width)} px`, async () => {
      withServer()
      const opened = vi.spyOn(window, 'open').mockReturnValue(null)
      await open('/projects/alpha?tab=repositories', width, height)
      const row = page
        .getByRole('group', { name: 'Open PRs', exact: true })
        .getByRole('button', { name: /Keep the header on one line/ })
      await expect.element(row).toBeVisible()
      await userEvent.click(row)
      expect(opened).toHaveBeenCalledWith(prUrl, '_blank', 'noopener,noreferrer')
    })
  }
})
