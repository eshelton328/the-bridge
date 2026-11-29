import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { clearReports, getReports } from '../errors/reporter.ts'
import { fakeInboxServer } from '../lib/fakeInboxServer.ts'
import { fakeProjectsServer } from '../lib/fakeProjectsServer.ts'
import { errorAnswer } from '../lib/fakeTranscriptServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { testRender, unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { routeTree } from './routeTree.gen.ts'

// A live project's Context drift panel grouped by repository (D01, d-135) with the contract-checked fakes only: the
// page paints with a loading row for each GitHub repository, then each group shows its kinds counted, its count and a
// chevron that opens its findings; Run check also runs each repository's check.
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

const checkedAt = new Date(Date.now() - 5 * 60_000).toISOString()
const webRun = {
  result: 'findings',
  checkedAt,
  commit: null,
  findings: [
    { kind: 'over-budget', path: 'web/AGENTS.md', detail: '(165 > 60 lines)' },
    { kind: 'over-budget', path: 'server/AGENTS.md', detail: '(90 > 60 lines)' },
    { kind: 'old-pointer', path: 'AGENTS.md', detail: null },
  ],
  total: 3,
}
const layoutRun = { result: 'findings', checkedAt, findings: [{ text: 'not a git clone: projects/alpha/notes.log' }] }
const repo = (id: string, github: boolean) => ({
  id,
  role: 'the app',
  github: github ? { owner: 'example-owner', name: id } : null,
})

/** The fakes as the page's fetch: Alpha with alpha-web on GitHub and alpha-notes local, and an empty Inbox. */
function withServer() {
  const projects = fakeProjectsServer(
    [{ slug: 'alpha', name: 'Alpha', purpose: 'Made up.', icon: null, pinned: false }],
    {
      drift: { alpha: layoutRun },
      detailRepositories: { alpha: [repo('alpha-web', true), repo('alpha-notes', false)] },
      repositoryDrift: { 'alpha/alpha-web': { last: webRun } },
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
  return projects
}

async function openAlpha(width: number, height: number) {
  await setViewport(width, height)
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/alpha'] }) })
  const view = await testRender(<RouterProvider router={router} />)
  onTestFinished(view.unmount)
  await expect.element(drift()).toBeVisible()
}

const drift = () => page.getByRole('region', { name: 'Context drift' })
const runButton = () => drift().getByRole('button', { name: /Run check|Checking/ })
const titles = () =>
  [...document.querySelectorAll('section[aria-label="Context drift"] .list-row__title')].map((el) => el.textContent)
/** Group `name`'s text: its title, meta and count, and its findings when open. */
const rowText = (name: string) =>
  document.querySelector(`section[aria-label="Context drift"] [data-figma="drift group · ${name}"]`)?.textContent ?? ''
const group = (name: string) => drift().getByRole('button', { name: new RegExp(`^${name}`) })

describe("A project's Context drift panel by repository (D01)", () => {
  for (const [width, height] of [
    [1440, 900],
    [1024, 1366],
    [390, 844],
  ] as const) {
    it(`paints before the repository's read answers, then shows its group, and a press opens it (${String(width)} px)`, async () => {
      const server = withServer()
      let answer: () => void = () => undefined
      const held = new Promise<void>((r) => (answer = r))
      server.answerNext('repositoryDrift', async () => {
        await held
        return Response.json({ last: webRun })
      })
      await openAlpha(width, height)
      // Only the GitHub repository is read; its group loads while the page and the folder layout show.
      await expect.element(group('Folder layout')).toBeVisible()
      expect(drift().getByText('3 findings').query()).toBeNull()
      await expect.element(page.getByRole('region', { name: 'Queue' })).toBeVisible()
      answer()
      await expect.element(drift().getByText('2 too long · 1 old links')).toBeVisible()
      await expect.element(drift().getByText('3 findings')).toBeVisible()
      expect(titles()).toEqual(['alpha-web', 'Folder layout'])
      expect(server.calls('repositoryDrift').map((c) => c.path)).toEqual([
        '/api/projects/alpha/repositories/alpha-web/drift',
      ])
      await expect.element(drift().getByText('4', { exact: true })).toBeVisible()
      await userEvent.click(group('alpha-web'))
      expect(titles()).toEqual([
        'alpha-web',
        'too long · web/AGENTS.md (165 > 60 lines)',
        'too long · server/AGENTS.md (90 > 60 lines)',
        'old links · AGENTS.md',
        'Folder layout',
      ])
      await userEvent.click(group('alpha-web'))
      expect(titles()).toEqual(['alpha-web', 'Folder layout'])
      expect(getReports()).toEqual([])
    })
  }

  it("runs the layout check and each repository's check on Run check", async () => {
    const server = withServer()
    await openAlpha(1440, 900)
    await expect.element(drift().getByText('3 findings')).toBeVisible()
    await userEvent.click(runButton())
    // Both checks ran clean: each group says so, and the repository's old count is gone.
    await expect.poll(() => drift().getByText('No drift found').all().length).toBe(2)
    expect(drift().getByText('3 findings').query()).toBeNull()
    expect(server.calls('runDrift').map((c) => c.path)).toEqual(['/api/projects/alpha/drift'])
    expect(server.calls('runRepositoryDrift')).toEqual([
      { call: 'runRepositoryDrift', path: '/api/projects/alpha/repositories/alpha-web/drift', body: {} },
    ])
    expect(titles()).toEqual(['alpha-web', 'Folder layout'])
  })

  it("shows each repository's run when the layout check's POST misses (Codex P2)", async () => {
    const server = withServer()
    await openAlpha(1440, 900)
    await expect.element(drift().getByText('3 findings')).toBeVisible()
    server.answerNext('runDrift', () =>
      errorAnswer({ kind: 'internal', message: 'Internal error', requestId: 'r-500' }, 500),
    )
    await userEvent.click(runButton())
    // The layout check's line shows, and the repository's clean run replaces its old findings.
    await expect.element(drift().getByText('Check not run — the server answered 500')).toBeVisible()
    await expect.poll(() => rowText('alpha-web')).toContain('No drift found')
    expect(drift().getByText('3 findings').query()).toBeNull()
    expect(rowText('Folder layout')).toContain('not a git clone: projects/alpha/notes.log')
    expect(titles()).toEqual(['alpha-web', 'Folder layout'])
    expect(getReports().map((r) => r.error.message)).toEqual(['A projects request missed: runDrift internal 500'])
  })

  it("keeps a repository's last findings when its run's POST misses (Codex P2)", async () => {
    const server = withServer()
    await openAlpha(1440, 900)
    await expect.element(drift().getByText('3 findings')).toBeVisible()
    server.answerNext('runRepositoryDrift', () =>
      errorAnswer({ kind: 'internal', message: 'Internal error', requestId: 'r-500' }, 500),
    )
    await userEvent.click(runButton())
    // The layout check ran clean; the repository keeps its count and findings with the miss's line.
    await expect.poll(() => rowText('Folder layout')).toContain('No drift found')
    await expect.poll(() => rowText('alpha-web')).toContain('Check not run — the server answered 500')
    expect(rowText('alpha-web')).toContain('3 findings')
    await userEvent.click(group('alpha-web'))
    expect(titles()).toEqual([
      'alpha-web',
      'too long · web/AGENTS.md (165 > 60 lines)',
      'too long · server/AGENTS.md (90 > 60 lines)',
      'old links · AGENTS.md',
      'Folder layout',
    ])
    expect(getReports().map((r) => r.error.message)).toEqual([
      'A projects request missed: runRepositoryDrift internal 500',
    ])
  })

  it("shows a repository's miss in its group and still shows the others", async () => {
    const server = withServer()
    server.answerNext('repositoryDrift', () =>
      errorAnswer({ kind: 'internal', message: 'Internal error', requestId: 'r-500' }, 500),
    )
    await openAlpha(1440, 900)
    await expect.element(drift().getByText('Not read — the server answered 500')).toBeVisible()
    await expect.element(group('Folder layout')).toBeVisible()
    expect(getReports().map((r) => r.error.message)).toContain(
      'A projects request missed: repositoryDrift internal 500',
    )
  })
})
