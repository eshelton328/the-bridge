import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { clearReports, getReports } from '../errors/reporter.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { open, withServer } from './architectureLiveHelpers.ts'

// The System scope's Parts panel (NCC-210) with the contract-checked fakes only: a row for each part of the kept
// diagram, its name over its `where` line; a part of a repository opens that repository's scope, and a part of no
// repository opens nothing (NCC-221). A repository's scope shows its Stack and no Parts panel.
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

describe("The System scope's Parts panel", () => {
  for (const [width, height] of [
    [1440, 900],
    [1024, 1366],
    [390, 844],
  ] as const) {
    it(`lists each part and opens a repository's scope from its row at ${String(width)} px`, async () => {
      withServer({ system: true })
      const router = await open('/projects/alpha?tab=architecture', width, height)
      const parts = page.getByRole('region', { name: 'Parts' })
      await expect.element(parts.getByText('example-app · web/')).toBeVisible()
      await expect.element(parts.getByText('serves the web app')).toBeVisible()
      // A part of no repository is no button.
      await expect.element(parts.getByRole('button', { name: /Sample proxy/ })).not.toBeInTheDocument()
      await userEvent.click(parts.getByRole('button', { name: /example-app web/ }))
      await expect.element(page.getByText('How example-app works')).toBeVisible()
      expect(router.state.location.search).toEqual({ tab: 'architecture', scope: 'example-app' })
      await expect.element(page.getByRole('region', { name: 'Parts' })).not.toBeInTheDocument()
      expect(getReports()).toEqual([])
    })
  }
})
