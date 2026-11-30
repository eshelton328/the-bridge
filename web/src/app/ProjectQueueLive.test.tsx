import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { clearReports } from '../errors/reporter.ts'
import { fakeProjectsServer } from '../lib/fakeProjectsServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { testRender, unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { routeTree } from './routeTree.gen.ts'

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

function stubProjectQueue(queueResponse: unknown) {
  const projects = fakeProjectsServer(
    [{ slug: 'alpha', name: 'Alpha', purpose: 'Test project.', icon: null, pinned: false }],
    { queueResponses: { alpha: queueResponse } },
  )
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const path = new URL(url, window.location.origin).pathname
      if (path === '/api/inbox')
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], counts: { needsYou: 0, total: 0 } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        )
      const answer = projects.handle(path, init)
      if (answer === undefined) throw new TypeError(`no stub for ${url}`)
      return answer
    }),
  )
  return projects
}

describe('Overview live Queue (f-008 increment four)', () => {
  it('renders In progress PRs and Up next Linear projects, expanding project issues on tap', async () => {
    stubProjectQueue({
      inProgress: [
        {
          kind: 'pull',
          id: '1111111111111111',
          pull: {
            repository: 'the-bridge',
            number: 710,
            title: 'Wire live Queue panel',
            status: 'inReview',
            url: 'https://github.com/eshelton328/the-bridge/pull/710',
            branch: 'erikshelton328/ncc-165-live-queue',
            updatedAt: '2026-11-29T23:00:00.000Z',
          },
          issue: 'NCC-165',
          priority: 2,
          owner: { chat: 'mac-mini/c1', title: 'bridge-coord' },
        },
        {
          kind: 'local',
          id: '2222222222222222',
          pull: {
            repository: 'the-bridge',
            number: 711,
            title: 'Local cleanup branch',
            status: 'draft',
            url: 'https://github.com/eshelton328/the-bridge/pull/711',
            branch: 'local-cleanup',
            updatedAt: '2026-11-29T23:00:00.000Z',
          },
          issue: null,
          priority: 0,
          owner: null,
        },
      ],
      unread: [],
      upNext: [
        {
          kind: 'linearProject',
          id: '3333333333333333',
          name: 'Projects app: increment four',
          status: 'Backlog',
          priority: 1,
          openIssues: 2,
          issues: [
            {
              id: '4444444444444444',
              issue: 'NCC-165',
              title: 'Show the live Queue on the Overview',
              state: 'Todo',
              priority: 2,
            },
          ],
        },
      ],
      linear: 'ok',
    })

    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/projects/alpha'] }),
    })
    await testRender(<RouterProvider router={router} />)

    await expect.element(page.getByText('Wire live Queue panel')).toBeVisible()
    await expect.element(page.getByText('NCC-165 · the-bridge#710 · bridge-coord')).toBeVisible()
    await expect.element(page.getByText('Local cleanup branch')).toBeVisible()
    await expect.element(page.getByText('Up next')).toBeVisible()
    await expect.element(page.getByText('Projects app: increment four')).toBeVisible()
    await expect.element(page.getByText('Show the live Queue on the Overview')).not.toBeInTheDocument()

    await userEvent.click(page.getByText('Projects app: increment four'))
    await expect.element(page.getByText('Show the live Queue on the Overview')).toBeVisible()
    await expect.element(page.getByText('NCC-165 · Todo')).toBeVisible()
  })

  it('shows the no-team message when project.yaml has no Linear team (R14)', async () => {
    stubProjectQueue({
      inProgress: [],
      unread: [],
      upNext: [],
      linear: 'noTeam',
    })

    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/projects/alpha'] }),
    })
    await testRender(<RouterProvider router={router} />)

    await expect.element(page.getByText('No Linear team in project.yaml')).toBeVisible()
  })
})
