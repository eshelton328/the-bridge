import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { clearReports, getReports } from '../errors/reporter.ts'
import { errorAnswer } from '../lib/fakeTranscriptServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { alphaScopes, liveFeed, open, withServer } from './architectureLiveHelpers.ts'

// A live project's Regenerate on the Architecture tab (f-008 increment two, R12) with the contract-checked fakes
// only: a press posts the shown scope's regenerate, and the button stays off while the run goes, with its line. On
// `architecture.changed` the tab reads again and shows the new diagram. A busy server (409) shows its line with no
// report; another miss shows its line and reports it. A run the server took that fails shows the line of its fault.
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

const regenerate = () => page.getByRole('button', { name: 'Regenerate' })
const newCommit = 'b'.repeat(40)

describe("A project's Regenerate (increment two, R12)", () => {
  for (const [width, height] of [
    [1440, 900],
    [1024, 1366],
    [390, 844],
  ] as const) {
    it(`runs the shown scope's diagram and shows the new one on architecture.changed at ${String(width)} px`, async () => {
      const projects = withServer()
      await open('/projects/alpha?tab=architecture&scope=example-app', width, height)
      await expect.element(page.getByText('Component view from main at aaaaaaa, 2026-11-28')).toBeVisible()
      await expect.poll(() => liveFeed().streams()).toBe(1)
      await userEvent.click(regenerate())
      await expect.element(page.getByRole('status').getByText('Making the diagram')).toBeVisible()
      await expect.element(regenerate()).toBeDisabled()
      await expect
        .poll(() => projects.calls('regenerate').map((r) => r.path))
        .toEqual(['/api/projects/alpha/architecture/example-app/regenerate'])
      const reads = projects.calls('diagram').length
      projects.setArchitecture(
        'alpha',
        alphaScopes.map((s) =>
          s.scope === 'example-app' ? { ...s, commit: newCommit, generatedAt: '2026-11-28T12:00:00.000Z' } : s,
        ),
      )
      liveFeed().emit('architecture.changed', { slug: 'alpha', scope: 'example-app' })
      await expect.element(page.getByText('Component view from main at bbbbbbb, 2026-11-28')).toBeVisible()
      await expect.element(regenerate()).toBeEnabled()
      expect(page.getByText('Making the diagram').query()).toBeNull()
      expect(projects.calls('diagram').length).toBeGreaterThan(reads)
      expect(getReports()).toEqual([])
    })
  }

  it('shows the line of a run that the server took and that failed, with the kept diagram', async () => {
    const projects = withServer()
    await open('/projects/alpha?tab=architecture&scope=example-app')
    await expect.poll(() => liveFeed().streams()).toBe(1)
    await userEvent.click(regenerate())
    await expect.element(regenerate()).toBeDisabled()
    await expect.poll(() => projects.calls('regenerate').length).toBe(1)
    await expect.element(page.getByRole('status').getByText('Making the diagram')).toBeVisible()
    projects.setArchitecture(
      'alpha',
      alphaScopes.map((s) =>
        s.scope === 'example-app' ? { ...s, failed: { at: '2026-11-28T12:00:00.000Z', code: 'not-built' } } : s,
      ),
    )
    liveFeed().emit('architecture.changed', { slug: 'alpha', scope: 'example-app' })
    await expect.element(page.getByRole('status').getByText('Last run failed — not-built, 2026-11-28')).toBeVisible()
    await expect.element(page.getByText('Component view from main at aaaaaaa, 2026-11-28')).toBeVisible()
    await expect.element(regenerate()).toBeEnabled()
    expect(getReports()).toEqual([])
  })

  it('shows the line of a busy server (409) with no report, and keeps Regenerate on', async () => {
    const projects = withServer()
    projects.answerNext('regenerate', () =>
      errorAnswer(
        { kind: 'architecture-busy', message: 'a diagram of another scope is running', requestId: 'r-409' },
        409,
      ),
    )
    await open('/projects/alpha?tab=architecture&scope=example-app')
    await userEvent.click(regenerate())
    await expect.element(page.getByRole('status').getByText('Not regenerated — the server answered 409')).toBeVisible()
    await expect.element(regenerate()).toBeEnabled()
    expect(getReports()).toEqual([])
  })

  it('shows the line of another miss and reports it', async () => {
    const projects = withServer()
    projects.answerNext('regenerate', () =>
      errorAnswer({ kind: 'internal', message: 'Internal error', requestId: 'r-500' }, 500),
    )
    await open('/projects/alpha?tab=architecture')
    await userEvent.click(regenerate())
    await expect.element(page.getByRole('status').getByText('Not regenerated — the server answered 500')).toBeVisible()
    expect(getReports().map((r) => r.error.message)).toEqual(['A projects request missed: regenerate internal 500'])
  })
})
