import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { testRender } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { stubLiveServer } from './liveServerStub.ts'
import { routeTree } from './routeTree.gen.ts'

stubLiveServer()

document.documentElement.classList.add('dark')
document.documentElement.dataset.pandaTheme = 'viewscreen'

let view: { unmount: () => Promise<void> } | undefined

afterEach(async () => {
  await view?.unmount()
  view = undefined
  resetAllStores()
})

const routes = [
  { path: '/', expected: '/inbox' },
  { path: '/inbox', expected: '/inbox' },
  { path: '/workspaces', expected: '/workspaces' },
  { path: '/artifacts', expected: '/artifacts' },
  { path: '/toolkit', expected: '/toolkit' },
  { path: '/projects', expected: '/projects' },
  { path: '/settings', expected: '/settings' },
] as const

describe('top-level routes smoke', () => {
  for (const { path, expected } of routes) {
    it(`renders ${path} without crashing`, async () => {
      const errors: string[] = []
      const onError = (e: ErrorEvent) => errors.push(e.message)
      const onRejection = (e: PromiseRejectionEvent) => errors.push(String(e.reason))
      window.addEventListener('error', onError)
      window.addEventListener('unhandledrejection', onRejection)
      try {
        const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [path] }) })
        view = await testRender(<RouterProvider router={router} />)
        await expect.poll(() => router.state.location.pathname).toBe(expected)
        await expect.poll(() => (document.body.textContent ?? '').trim().length).toBeGreaterThan(0)
        expect(errors).toEqual([])
      } finally {
        window.removeEventListener('error', onError)
        window.removeEventListener('unhandledrejection', onRejection)
      }
    })
  }
})
