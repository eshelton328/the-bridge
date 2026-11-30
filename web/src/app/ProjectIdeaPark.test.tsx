import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { clearReports, getReports } from '../errors/reporter.ts'
import { fakeProjectsServer } from '../lib/fakeProjectsServer.ts'
import { errorAnswer } from '../lib/fakeTranscriptServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { testRender, unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { routeTree } from './routeTree.gen.ts'

// Park and Reopen on an idea's page (R17, NCC-200) with the contract-checked fake only, never the real brain.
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

const id = '3f0c6a52-6a1e-4d55-9a4e-2f1b8f1d0a01'

/** The fake as the page's fetch: Alpha with one open idea. */
function withServer() {
  const projects = fakeProjectsServer(
    [{ slug: 'alpha', name: 'Alpha', purpose: 'Made up.', icon: null, pinned: false }],
    {
      ideas: {
        alpha: [
          {
            idea: {
              id,
              title: 'Sample idea about speech',
              summary: '',
              tags: [],
              kind: 'idea',
              state: 'open',
              updated: '2026-11-20T10:00:00.000Z',
            },
            body: '# Sample idea about speech\n\nTalk to a chat from the phone.\n',
            file: 'ideas/speech.md',
            created: '2026-11-20T10:00:00.000Z',
            source: 'chat',
            links: [],
          },
        ],
      },
    },
  )
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const answer = projects.handle(new URL(url, window.location.origin).pathname, init)
      if (answer === undefined) throw new TypeError(`no stub for ${url}`)
      return answer
    }),
  )
  return projects
}

async function openIdea(width: number, height: number) {
  await setViewport(width, height)
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/projects/alpha?tab=ideas&idea=${id}`] }),
  })
  const view = await testRender(<RouterProvider router={router} />)
  onTestFinished(view.unmount)
  return router
}

describe('Park and Reopen (R17)', () => {
  for (const [width, height] of [
    [1440, 900],
    [1024, 1366],
    [390, 844],
  ] as const) {
    it(`parks the idea, then reopens it, and reads it again each time at ${String(width)} px`, async () => {
      const projects = withServer()
      const router = await openIdea(width, height)
      await userEvent.click(page.getByRole('button', { name: 'Park' }))
      await expect.element(page.getByRole('button', { name: 'Reopen' })).toBeVisible()
      await userEvent.click(page.getByRole('button', { name: 'Reopen' }))
      await expect.element(page.getByRole('button', { name: 'Park' })).toBeVisible()
      expect(projects.calls('ideaState').map((r) => r.body)).toEqual([{ state: 'parked' }, { state: 'open' }])
      // The loader read the idea again after each write; the page stays on it.
      expect(projects.calls('idea').length).toBeGreaterThanOrEqual(3)
      expect(router.state.location.search).toEqual({ tab: 'ideas', idea: id })
      expect(getReports()).toEqual([])
    })
  }

  it('keeps the button and says the brain was busy, then parks when pressed again', async () => {
    const projects = withServer()
    projects.answerNext('ideaState', () =>
      errorAnswer({ kind: 'brain-busy', message: 'another git command runs', requestId: 'r-503' }, 503),
    )
    await openIdea(390, 844)
    await userEvent.click(page.getByRole('button', { name: 'Park' }))
    await expect.element(page.getByRole('status')).toHaveTextContent('Not parked — the server answered 503')
    await userEvent.click(page.getByRole('button', { name: 'Park' }))
    await expect.element(page.getByRole('button', { name: 'Reopen' })).toBeVisible()
    await expect.element(page.getByText('Not parked — the server answered 503')).not.toBeInTheDocument()
  })
})
