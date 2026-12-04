import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { rootErrorOptions } from '../errors/rootErrorOptions.ts'
import { RouteError } from '../errors/RouteError.tsx'
import { resetRetries } from '../errors/retryGuard.ts'
import { fakeTranscriptServer } from '../lib/fakeTranscriptServer.ts'
import { fakeWorkspacesServer } from '../lib/fakeWorkspacesServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { testRender } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { stubLiveServer } from './liveServerStub.ts'
import { routeTree } from './routeTree.gen.ts'

// Regression test for multi-line composer updates (live dictation or typing past line 2) on tablet/phone:
// `@zag-js/auto-resize` temporarily set `textarea.style.height = 'auto'` on every value change, shrinking the
// ScrollFrame footer, clamping the transcript scroller upward, and firing a stray scroll event that unpinned the
// transcript once `layoutScrollMs` elapsed. With zero-collapse autoresize, streaming updates across lines 2, 3, and 4
// keep the transcript pinned to the bottom so the newest reply stays visible above the growing composer.
document.documentElement.classList.add('dark')
document.documentElement.dataset.pandaTheme = 'viewscreen'

const workspace = 'mac-mini/w-live'
const plan = 'mac-mini/c1'
const title = 'voice scroll test'

const longEntries = Array.from({ length: 24 }, (_, i) => ({
  type: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
  id: `e-${String(i)}`,
  text:
    i === 23
      ? 'Final assistant message that must stay visible above the growing composer.'
      : `Message ${String(i)} with enough content to overflow the tablet viewport cleanly.`,
  cut: false,
}))

function withLongChat() {
  const transcripts = fakeTranscriptServer({ uploads: { chunkSize: 4 } })
  transcripts.set(plan, longEntries)
  const workspaces = fakeWorkspacesServer(transcripts, {
    machine: 'mac-mini',
    workspaces: [
      {
        id: workspace,
        label: 'live work',
        chats: [
          {
            id: plan,
            kind: 'claude',
            title,
            model: 'claude-opus-5-5',
            contextUsed: null,
            modelId: null,
            effort: null,
            pane: `${plan}-pane`,
            status: 'idle',
            parent: null,
          },
        ],
      },
    ],
  })
  vi.stubGlobal('XMLHttpRequest', transcripts.uploads.XMLHttpRequest)
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const path = new URL(url, window.location.origin).pathname
      const answer = transcripts.handle(path, init) ?? workspaces.handle(path, init)
      if (answer !== undefined) return Promise.resolve(answer)
      return Promise.reject(new TypeError(`no stub for ${url}`))
    }),
  )
}

let view: { unmount: () => Promise<void> } | undefined

stubLiveServer()
answerLateServerReads()

afterEach(async () => {
  await view?.unmount()
  view = undefined
  resetAllStores()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetRetries()
  queryClient.clear()
  await setViewport(1512, 982)
})

const chatOf = () => page.getByRole('region', { name: title })
const box = () => chatOf().getByRole('textbox')

function scrollerOf(): HTMLElement {
  const body = chatOf().element().querySelector('.scroll-frame__body')
  if (!(body instanceof HTMLElement)) throw new Error('no scroll-frame body')
  return body
}

const fromEnd = (el: HTMLElement) => Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight)

describe('pinned transcript during multi-line composer updates', () => {
  it('stays pinned to the bottom when text grows across lines 2, 3, and 4 past layoutScrollMs', async () => {
    withLongChat()
    await setViewport(744, 1133)
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/'] }),
      defaultErrorComponent: RouteError,
    })
    view = await testRender(<RouterProvider router={router} />, rootErrorOptions)
    await expect.poll(() => document.querySelector('.app-shell__root')).not.toBeNull()
    const root = [...document.body.children].filter((el) => el.querySelector('.app-shell__root') !== null).at(-1)
    if (!(root instanceof HTMLElement)) throw new Error('no root')
    root.style.height = '100%'

    await userEvent.click(page.getByRole('button', { name: 'Workspaces', exact: true }))
    await expect.poll(() => router.state.location.pathname).toBe('/workspaces')
    await userEvent.click(page.getByText(title, { exact: true }).first())
    await expect.element(box()).toBeVisible()
    await document.fonts.ready

    const scroller = scrollerOf()
    await expect.poll(() => fromEnd(scroller)).toBeLessThanOrEqual(2)

    await userEvent.click(box())
    await userEvent.type(
      box(),
      'This is a test of live speech to text wrapping onto the second line inside the tablet composer right now',
    )
    await expect.poll(() => fromEnd(scroller)).toBeLessThanOrEqual(2)

    // Wait past usePinnedEnd's layoutScrollMs (1500 ms), then keep adding words on lines 2, 3, and 4.
    await new Promise((resolve) => window.setTimeout(resolve, 1650))

    await userEvent.type(box(), ' and adding another word on line two')
    await expect.poll(() => fromEnd(scroller)).toBeLessThanOrEqual(2)

    await userEvent.type(
      box(),
      ' followed by even more dictated words that wrap onto line three and then continue smoothly onto line four without unpinning or clipping the final message.',
    )
    await expect.poll(() => fromEnd(scroller)).toBeLessThanOrEqual(2)

    const textarea = box().element()
    expect(textarea.getBoundingClientRect().height).toBeGreaterThan(55)
  })
})
