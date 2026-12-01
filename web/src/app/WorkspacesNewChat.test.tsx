import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { afterEach, describe, expect, it, onTestFailed, onTestFinished, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { ErrorTray } from '../errors/ErrorTray.tsx'
import { clearReports, getReports } from '../errors/reporter.ts'
import { rootErrorOptions } from '../errors/rootErrorOptions.ts'
import { RouteError } from '../errors/RouteError.tsx'
import { resetRetries } from '../errors/retryGuard.ts'
import { errorAnswer, type FakeTranscriptServer, fakeTranscriptServer } from '../lib/fakeTranscriptServer.ts'
import {
  type FakeWorkspacesOptions,
  type FakeWorkspacesServer,
  fakeWorkspacesServer,
} from '../lib/fakeWorkspacesServer.ts'
import { answerLateServerReads } from '../lib/lateServerReads.ts'
import { queryClient } from '../lib/queryClient.ts'
import { setViewport } from '../lib/rendering.ts'
import { testRender } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { markApp } from './appMarker.ts'
import { stubLiveServer } from './liveServerStub.ts'
import { routeTree } from './routeTree.gen.ts'

// W3: New chat starts a live Claude chat (backend #378 to #381). Each test
// takes the owner's path: the app with no URL parameters, Workspaces, then
// the phone's + or the desktop pane's menu, with the contract-checked fakes
// as the server. The chat opens when the workspace list shows its pane, and
// a first message goes to it once it is ready, with a send ID.
document.documentElement.classList.add('dark')
document.documentElement.dataset.pandaTheme = 'viewscreen'

const live = 'mac-mini/w-live'
const plan = 'mac-mini/c1'
const review = 'mac-mini/c2'

const summary = (id: string, title: string) => ({
  id,
  kind: 'claude',
  title,
  model: 'claude-opus-5-5',
  contextUsed: null,
  modelId: null,
  effort: null,
  pane: `${id}-pane`,
  status: 'idle',
  parent: null,
})
const list = {
  machine: 'mac-mini',
  workspaces: [{ id: live, label: 'live work', chats: [summary(plan, 'plan the slice'), summary(review, 'notes')] }],
}

type Fakes = { list: FakeWorkspacesServer; chats: FakeTranscriptServer }

/** Each request the fakes get, with its time; the NCC-175 probe reads it. */
const requests: { at: number; what: string }[] = []

/**
 * NCC-175 probe, out when its cause is proved: each swap or move of the workspace sidebar button, seen each frame,
 * and each request since the call, with its ms from the call. A test's fail message gets them, beside its trace.
 */
function watchSidebarButton(): () => { marks: string[]; requests: string[] } {
  const start = performance.now()
  const at = (time: number) => Math.round(time - start)
  const button = () => document.querySelector('button[aria-label$="the workspace sidebar"]')
  const place = (node: Element | null) => {
    const box = node?.getBoundingClientRect()
    return box === undefined ? 'none' : `${String(Math.round(box.x))},${String(Math.round(box.y))}`
  }
  const marks: string[] = []
  let node = button()
  let seen = place(node)
  let watching = true
  const look = () => {
    if (!watching) return
    const next = button()
    const where = place(next)
    if (next !== node || where !== seen)
      marks.push(
        `${String(at(performance.now()))} ${next === node ? 'moved' : 'new'} ${next?.getAttribute('aria-label') ?? 'none'} ${where}`,
      )
    node = next
    seen = where
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
  onTestFinished(() => {
    watching = false
  })
  requests.length = 0
  return () => ({ marks, requests: requests.map((r) => `${String(at(r.at))} ${r.what}`) })
}

/**
 * The fakes; with `hold`, each start's answer waits for it, with `noLayout` each layout read answers 502, and with
 * `tabs` the workspace's herdr tabs (one tab of both chats when not set); `workspaceList` is the server's list.
 */
function withChats(
  hold?: Promise<void>,
  noLayout = false,
  tabs?: FakeWorkspacesOptions['tabs'],
  workspaceList: typeof list = list,
): Fakes {
  const chats = fakeTranscriptServer()
  for (const w of workspaceList.workspaces) for (const c of w.chats) chats.set(c.id, [])
  const workspaces = fakeWorkspacesServer(chats, workspaceList, tabs === undefined ? {} : { tabs })
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const path = new URL(url, window.location.origin).pathname
      requests.push({ at: performance.now(), what: `${init?.method ?? 'GET'} ${path}` })
      if (noLayout && path.endsWith('/layout')) return Promise.resolve(new Response('Bad Gateway', { status: 502 }))
      if (hold !== undefined && path === '/api/chats')
        return hold.then(() => workspaces.handle(path, init) ?? Promise.reject(new TypeError('no start answer')))
      const answer = chats.handle(path, init) ?? workspaces.handle(path, init)
      if (answer !== undefined) return Promise.resolve(answer)
      return Promise.reject(new TypeError(`no stub for ${url}`))
    }),
  )
  return { list: workspaces, chats }
}

let view: { unmount: () => Promise<void> } | undefined

stubLiveServer()
answerLateServerReads()

afterEach(async () => {
  await view?.unmount()
  view = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetRetries()
  queryClient.clear()
  clearReports()
  resetAllStores()
  await setViewport(1512, 982)
})

const phone = [390, 844] as const
const desktop = [1512, 982] as const

async function tapWorkspaces(size: readonly [number, number]) {
  await setViewport(size[0], size[1])
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultErrorComponent: RouteError,
  })
  const before = new Set(document.body.children)
  view = await testRender(
    <>
      <RouterProvider router={router} />
      <ErrorTray />
    </>,
    rootErrorOptions,
  )
  const container = [...document.body.children].find((child) => !before.has(child))
  if (container === undefined) throw new Error('no view container')
  container.id = 'root'
  onTestFinished(markApp())
  onTestFinished(() => {
    container.removeAttribute('id')
  })
  await userEvent.click(page.getByRole('button', { name: 'Workspaces', exact: true }))
  await expect.poll(() => router.state.location.pathname).toBe('/workspaces')
  await expect.element(page.getByText('plan the slice', { exact: true }).first()).toBeVisible()
  return router
}

/** The phone's + and its New chat: the form fills the screen. */
async function openPhoneForm() {
  await userEvent.click(page.getByRole('button', { name: 'New chat or workspace' }))
  await userEvent.click(page.getByRole('menuitem', { name: 'New chat' }))
  await expect.element(page.getByRole('button', { name: 'Start chat' })).toBeVisible()
}

const nameField = () => page.getByRole('textbox', { name: 'NAME · OPTIONAL' })
const messageBox = () => page.getByRole('textbox', { name: 'FIRST MESSAGE' })
const startButton = () => page.getByRole('button', { name: /^(Start chat|Starting…)$/ })

/** The create ID of each start the page posted. */
const createIds = (fakes: Fakes) =>
  fakes.list.starts.map((body) =>
    typeof body === 'object' && body !== null && 'createId' in body ? body.createId : undefined,
  )

/** Types the form's name and first message, then taps Start chat. */
async function fill(name: string, message: string) {
  if (name !== '') await userEvent.fill(nameField(), name)
  if (message !== '') await userEvent.fill(messageBox(), message)
  await userEvent.click(startButton())
}

const quiet = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms))

// R74 (the owner: "when you create a new chat … and try to go to a different chat it takes you back to the new one"):
// the new chat's tab showed in place of herdr's active one (`shownTabs`), and a row's tap set only the focused pane, so
// the shown tab and its focus came back. A row now shows its own chat's tab.
describe('a row after a new chat (R74)', () => {
  // herdr's active tab holds the plan, a second tab the notes; the new chat gets a third.
  const twoTabs = { [live]: [[plan], [review]] }
  const back = () => page.getByRole('button', { name: 'Back to Workspaces' }).first()

  it('opens each tapped row on the phone, one in the active tab and one in another, after a new chat', async () => {
    withChats(undefined, false, twoTabs)
    await tapWorkspaces(phone)
    await openPhoneForm()
    await fill('fresh-start', '')
    await expect.element(page.getByRole('heading', { name: 'fresh-start' })).toBeVisible()
    await userEvent.click(back())
    await userEvent.click(page.getByText('plan the slice', { exact: true }).first())
    await expect.element(page.getByRole('heading', { name: 'plan the slice' })).toBeVisible()
    expect(page.getByRole('heading', { name: 'fresh-start' }).elements()).toHaveLength(0)
    await userEvent.click(back())
    await userEvent.click(page.getByText('notes', { exact: true }).first())
    await expect.element(page.getByRole('heading', { name: 'notes' })).toBeVisible()
    expect(page.getByRole('heading', { name: 'fresh-start' }).elements()).toHaveLength(0)
    await quiet()
    await expect.element(page.getByRole('heading', { name: 'notes' })).toBeVisible()
    expect(getReports()).toEqual([])
  })

  it('shows the tapped row’s own tab, focused, on the desktop after a new chat', async () => {
    const fakes = withChats(undefined, false, twoTabs)
    const probe = watchSidebarButton()
    onTestFailed(({ task }) => {
      for (const error of task.result?.errors ?? []) error.message += `\nnew-chat probe ${JSON.stringify(probe())}`
    })
    await tapWorkspaces(desktop)
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    await userEvent.click(page.getByRole('button', { name: 'New chat in live work' }))
    await fill('tab-three', '')
    await expect.element(page.getByRole('button', { name: 'Maximise tab-three' })).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'Show the workspace sidebar' }))
    // The notes are in a tab that is neither herdr's active one nor the new one.
    await userEvent.click(page.getByText('notes', { exact: true }).first())
    await expect.element(page.getByRole('heading', { name: 'notes' })).toBeVisible()
    // With the sidebar hidden, the workbench draws the notes' tab, not the new one.
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    await expect.element(page.getByRole('button', { name: 'Maximise notes' })).toBeVisible()
    expect(page.getByRole('button', { name: 'Maximise tab-three' }).elements()).toHaveLength(0)
    // The plan is in herdr's active tab, which shows again.
    await userEvent.click(page.getByRole('button', { name: 'Show the workspace sidebar' }))
    await userEvent.click(page.getByText('plan the slice', { exact: true }).first())
    await expect.element(page.getByRole('heading', { name: 'plan the slice' })).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    await expect.element(page.getByRole('button', { name: 'Maximise plan the slice' })).toBeVisible()
    expect(page.getByRole('button', { name: 'Maximise notes' }).elements()).toHaveLength(0)
    expect(page.getByRole('button', { name: 'Maximise tab-three' }).elements()).toHaveLength(0)
    await quiet()
    // A row's tap moves nothing in herdr: no focus goes to the owner's terminal.
    expect(fakes.list.writes.filter((w) => w.action === 'focus')).toEqual([])
    expect(getReports()).toEqual([])
  })

  it('opens a push link’s chat in a tab that is not herdr’s active one, after a new chat, on the desktop', async () => {
    withChats(undefined, false, twoTabs)
    const router = await tapWorkspaces(desktop)
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    await userEvent.click(page.getByRole('button', { name: 'New chat in live work' }))
    await fill('tab-three', '')
    await expect.element(page.getByRole('button', { name: 'Maximise tab-three' })).toBeVisible()
    // A tap on a push notification for the notes (d-118, useChatLink.ts).
    await router.navigate({ to: '/workspaces', search: { chat: review } })
    await expect.element(page.getByRole('button', { name: 'Maximise notes' })).toBeVisible()
    expect(page.getByRole('button', { name: 'Maximise tab-three' }).elements()).toHaveLength(0)
    await expect.poll(() => router.state.location.search).toEqual({})
    expect(getReports()).toEqual([])
  })

  it('opens a row’s chat that a five-pane tab leaves out of its drawn panes, on the desktop', async () => {
    const more = ['c3', 'c4', 'c5'].map((c) => summary(`mac-mini/${c}`, `chat ${c}`))
    const five = {
      ...list,
      workspaces: [
        { id: live, label: 'live work', chats: [summary(plan, 'plan the slice'), ...more, summary(review, 'notes')] },
      ],
    }
    withChats(undefined, false, { [live]: [[plan, ...more.map((c) => c.id), review]] }, five)
    await tapWorkspaces(desktop)
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    // herdr's focused plan and its neighbours fill the four panes; the notes, fifth, are not drawn.
    await expect.element(page.getByRole('button', { name: 'Maximise chat c5' })).toBeVisible()
    expect(page.getByRole('button', { name: 'Maximise notes' }).elements()).toHaveLength(0)
    await userEvent.click(page.getByRole('button', { name: 'Show the workspace sidebar' }))
    await userEvent.click(page.getByText('notes', { exact: true }).first())
    await expect.element(page.getByRole('heading', { name: 'notes' })).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    await expect.element(page.getByRole('button', { name: 'Maximise notes' })).toBeVisible()
    expect(getReports()).toEqual([])
  })

  it('opens a chat of another workspace on the phone after a row showed another tab', async () => {
    const other = 'mac-mini/w-other'
    const elsewhere = 'mac-mini/c9'
    const two = {
      ...list,
      workspaces: [...list.workspaces, { id: other, label: 'side work', chats: [summary(elsewhere, 'far chat')] }],
    }
    withChats(undefined, false, twoTabs, two)
    await tapWorkspaces(phone)
    await openPhoneForm()
    await fill('fresh-start', '')
    await expect.element(page.getByRole('heading', { name: 'fresh-start' })).toBeVisible()
    await userEvent.click(back())
    // The notes' tab is not herdr's active one, so the row shows it.
    await userEvent.click(page.getByText('notes', { exact: true }).first())
    await expect.element(page.getByRole('heading', { name: 'notes' })).toBeVisible()
    await userEvent.click(back())
    await userEvent.click(page.getByText('far chat', { exact: true }).first())
    await expect.element(page.getByRole('heading', { name: 'far chat' })).toBeVisible()
    expect(page.getByRole('heading', { name: 'notes' }).elements()).toHaveLength(0)
    await quiet()
    await expect.element(page.getByRole('heading', { name: 'far chat' })).toBeVisible()
    expect(getReports()).toEqual([])
  })
})

describe('New chat on the live page (W3)', () => {
  it('starts a chat in a new tab from the phone, opens it and sends the first message once', async () => {
    const fakes = withChats()
    await tapWorkspaces(phone)
    await openPhoneForm()
    await expect.element(page.getByText('new tab')).toBeVisible()
    await fill('fresh-start', 'hello there')
    await expect.element(page.getByRole('heading', { name: 'fresh-start' })).toBeVisible()
    expect(fakes.list.starts).toEqual([
      { kind: 'claude', name: 'fresh-start', place: { in: 'tab', workspace: live }, createId: createIds(fakes)[0] },
    ])
    await expect.poll(() => fakes.chats.prompts).toEqual([{ chat: 'mac-mini/new1', text: 'hello there' }])
    expect(fakes.chats.sendIds).toHaveLength(1)
    await quiet()
    expect(fakes.chats.prompts).toHaveLength(1)
    expect(getReports()).toEqual([])
  })

  it('starts a chat in a new tab from the desktop tab row, and shows that tab', async () => {
    const fakes = withChats()
    await tapWorkspaces(desktop)
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    await userEvent.click(page.getByRole('button', { name: 'New chat in live work' }))
    await expect.element(page.getByText('new tab')).toBeVisible()
    await fill('tab-two', '')
    await expect.element(page.getByRole('button', { name: 'Maximise tab-two' })).toBeVisible()
    expect(page.getByRole('button', { name: 'Maximise plan the slice' }).elements()).toHaveLength(0)
    expect(fakes.list.tabs(live).map((t) => t.chats)).toEqual([[plan, review], ['mac-mini/new1']])
    expect(fakes.chats.prompts).toEqual([])
  })

  it('shows the second new tab alone when a new tab is shown already', async () => {
    const fakes = withChats()
    await tapWorkspaces(desktop)
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    await userEvent.click(page.getByRole('button', { name: 'New chat in live work' }))
    await fill('tab-two', '')
    await expect.element(page.getByRole('button', { name: 'Maximise tab-two' })).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'New chat in live work' }))
    await fill('tab-three', '')
    await expect.element(page.getByRole('button', { name: 'Maximise tab-three' })).toBeVisible()
    await quiet()
    expect(page.getByRole('button', { name: 'Maximise tab-two' }).elements()).toHaveLength(0)
    expect(page.getByRole('button', { name: 'Maximise plan the slice' }).elements()).toHaveLength(0)
    expect(fakes.list.tabs(live).map((t) => t.chats)).toEqual([[plan, review], ['mac-mini/new1'], ['mac-mini/new2']])
  })

  it('opens nothing and sends nothing for a start cancelled before it answered, in a form opened again', async () => {
    let answer = (): void => undefined
    const fakes = withChats(
      new Promise<void>((resolve) => {
        answer = resolve
      }),
    )
    await tapWorkspaces(phone)
    await openPhoneForm()
    await fill('given-up', 'never send')
    await expect.element(page.getByRole('button', { name: 'Starting…' })).toBeDisabled()
    await userEvent.click(page.getByRole('button', { name: 'Cancel' }))
    await openPhoneForm()
    answer()
    await expect.poll(() => fakes.list.starts).toHaveLength(1)
    await quiet()
    expect(page.getByRole('heading', { name: 'given-up' }).elements()).toHaveLength(0)
    await expect.element(page.getByRole('button', { name: 'Start chat' })).toBeEnabled()
    expect(fakes.chats.prompts).toEqual([])
  })

  it('names a chat the owner left unnamed, so a lost answer finds it by its name', async () => {
    const fakes = withChats()
    await tapWorkspaces(phone)
    await openPhoneForm()
    await fill('', 'hi')
    await expect.poll(() => fakes.list.starts).toHaveLength(1)
    const [body] = fakes.list.starts
    expect(typeof body === 'object' && body !== null && 'name' in body ? body.name : undefined).toMatch(
      /^chat-[0-9a-f]{6}$/,
    )
  })

  it('starts a chat beside a desktop pane from its menu, in its split', async () => {
    const fakes = withChats()
    await tapWorkspaces(desktop)
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    await userEvent.click(page.getByRole('button', { name: 'plan the slice actions' }))
    await userEvent.click(page.getByRole('menuitem', { name: 'New chat' }))
    await expect.element(page.getByText('beside plan the slice')).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'MODEL: Default model' }))
    await userEvent.click(page.getByRole('menuitemradio', { name: 'Sonnet' }))
    await fill('look-here', 'look here')
    await expect.element(page.getByRole('button', { name: 'Maximise look-here' })).toBeVisible()
    expect(fakes.list.starts).toEqual([
      {
        kind: 'claude',
        name: 'look-here',
        model: 'sonnet',
        place: { in: 'split', beside: plan, direction: 'row' },
        createId: createIds(fakes)[0],
      },
    ])
    expect(fakes.list.tabs(live).map((t) => t.chats)).toEqual([[plan, 'mac-mini/new1', review]])
    await expect.poll(() => fakes.chats.prompts).toEqual([{ chat: 'mac-mini/new1', text: 'look here' }])
    await expect.element(page.getByRole('dialog', { name: 'New chat' })).not.toBeInTheDocument()
  })

  it('starts a chat beside a desktop pane while the layout read fails', async () => {
    const fakes = withChats(undefined, true)
    await tapWorkspaces(desktop)
    await userEvent.click(page.getByRole('button', { name: 'Hide the workspace sidebar' }))
    await expect.element(page.getByText(/^Layout not live/)).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'plan the slice actions' }))
    await userEvent.click(page.getByRole('menuitem', { name: 'New chat' }))
    await expect.element(page.getByText('beside plan the slice')).toBeVisible()
    await fill('no-layout', '')
    await expect.poll(() => fakes.list.starts).toHaveLength(1)
    expect(fakes.list.starts[0]).toMatchObject({ place: { in: 'split', beside: plan, direction: 'row' } })
  })

  it('opens a chat that needs the owner with its line, and keeps the first message in its box', async () => {
    const fakes = withChats()
    fakes.list.startAs('needsYou')
    await tapWorkspaces(phone)
    await openPhoneForm()
    await fill('', 'wait for me')
    await expect.element(page.getByText('This chat needs you on the Mac')).toBeVisible()
    await expect.element(page.getByRole('textbox', { name: /Message/ })).toHaveValue('wait for me')
    await quiet()
    expect(fakes.chats.prompts).toEqual([])
  })

  it('shows a name that does not fit or that another chat has under the name, and a new create ID each time', async () => {
    const fakes = withChats()
    await tapWorkspaces(phone)
    await openPhoneForm()
    await fill('9 lives', '')
    await expect.element(page.getByText(/Start with a small letter/)).toBeVisible()
    expect(fakes.list.starts).toEqual([])
    await fill('notes', '')
    await expect.element(page.getByText('Another chat has this name')).toBeVisible()
    await fill('other-notes', '')
    await expect.element(page.getByRole('heading', { name: 'other-notes' })).toBeVisible()
    const ids = createIds(fakes)
    expect(ids).toHaveLength(2)
    expect(ids[0]).not.toBe(ids[1])
    expect(getReports()).toEqual([])
  })

  it('retries a 502 with the same create ID', async () => {
    const fakes = withChats()
    fakes.list.answerNextStart(() =>
      errorAnswer({ kind: 'herdr-bad-reply', message: 'Bad reply', requestId: 'r-502' }, 502),
    )
    await tapWorkspaces(phone)
    await openPhoneForm()
    await fill('', 'go')
    await expect.element(page.getByText('Could not start the chat')).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'Retry' }))
    await expect.element(page.getByRole('heading', { name: /^chat-[0-9a-f]{6}$/ })).toBeVisible()
    const ids = createIds(fakes)
    expect(ids).toHaveLength(2)
    expect(ids[1]).toBe(ids[0])
    await expect.poll(() => fakes.chats.prompts).toEqual([{ chat: 'mac-mini/new1', text: 'go' }])
    expect(getReports().map((r) => r.error.message)).toEqual(['A chat start missed: herdr-bad-reply 502'])
  })

  it('finds the chat in the list when the retry is a duplicate create', async () => {
    const fakes = withChats()
    fakes.list.answerNextStart(
      () => errorAnswer({ kind: 'herdr-unavailable', message: 'Down', requestId: 'r-503' }, 503),
      true,
    )
    await tapWorkspaces(phone)
    await openPhoneForm()
    await fill('lost-answer', 'once')
    await expect.element(page.getByText('Could not start the chat')).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'Retry' }))
    await expect.element(page.getByRole('heading', { name: 'lost-answer' })).toBeVisible()
    expect(createIds(fakes)[1]).toBe(createIds(fakes)[0])
    await expect.poll(() => fakes.chats.prompts).toEqual([{ chat: 'mac-mini/new1', text: 'once' }])
  })

  it('keeps Starting… for a chat that was not ready in time, and opens it when the list shows it ready', async () => {
    const fakes = withChats()
    fakes.list.startAs('starting')
    await tapWorkspaces(phone)
    await openPhoneForm()
    await fill('slow-one', 'when ready')
    await expect.element(page.getByRole('button', { name: 'Starting…' })).toBeDisabled()
    await quiet()
    expect(fakes.chats.prompts).toEqual([])
    fakes.list.setStatus('mac-mini/new1', 'idle')
    await expect.element(page.getByRole('heading', { name: 'slow-one' })).toBeVisible()
    await expect.poll(() => fakes.chats.prompts).toEqual([{ chat: 'mac-mini/new1', text: 'when ready' }])
  })

  // AppShell takes a touch tap outside a field and outside `[data-keyboard-keep]` while the keyboard is up as a tap
  // that only closes the keyboard, and swallows its click. Start chat sits on the keyboard with the first message
  // focused (M11), so a finger's first tap there must start the chat (WebKit at 390 x 844: the click never reached
  // React while the form's first message had the focus).
  it('starts the chat on the first finger tap of Start chat with the keyboard up, on the phone', async () => {
    const fakes = withChats()
    const viewport = new FakeViewport()
    replaceVisualViewport(viewport)
    await tapWorkspaces(phone)
    await openPhoneForm()
    await userEvent.fill(messageBox(), 'typed on the phone')
    await expect.element(messageBox()).toHaveFocus()
    viewport.move(phone[1] - 346)
    const shell = document.querySelector<HTMLElement>('.app-shell__root')
    await expect.poll(() => shell?.style.getPropertyValue('--app-shell-keyboard')).not.toBe('')
    tap(startButton().element())
    await expect.poll(() => fakes.list.starts).toHaveLength(1)
    await expect.poll(() => fakes.chats.prompts).toEqual([{ chat: 'mac-mini/new1', text: 'typed on the phone' }])
  })

  it('starts an Antigravity chat with a picked model, delivers the first message, and switches models from the header chip', async () => {
    const fakes = withChats()
    await tapWorkspaces(phone)
    await openPhoneForm()
    await userEvent.click(page.getByRole('button', { name: 'Antigravity' }))
    await expect.element(page.getByRole('button', { name: 'Antigravity' })).toHaveAttribute('aria-pressed', 'true')
    // Model picker switches to Antigravity models and lets the user pick one.
    await userEvent.click(page.getByRole('button', { name: 'MODEL: Default model' }))
    await userEvent.click(page.getByRole('menuitemradio', { name: 'Gemini 4 Neon (High)' }))
    await fill('agy-check', 'hello antigravity')
    await expect.element(page.getByRole('heading', { name: 'agy-check' })).toBeVisible()
    expect(fakes.list.starts).toHaveLength(1)
    expect(fakes.list.starts[0]).toMatchObject({
      kind: 'agy',
      name: 'agy-check',
      model: 'gemini-4-neon-high',
      place: { in: 'tab', workspace: live },
    })
    await expect.poll(() => fakes.chats.prompts).toEqual([{ chat: 'mac-mini/new1', text: 'hello antigravity' }])
    // The running Antigravity chat header exposes the model chip and switches models in place.
    await userEvent.click(page.getByRole('button', { name: 'Model: Gemini 4 Neon (High)' }))
    await userEvent.click(page.getByRole('menuitemradio', { name: 'Gemini 4 Carbon (High)' }))
    await expect
      .poll(() => fakes.list.models)
      .toEqual([{ chat: 'mac-mini/new1', body: { model: 'gemini-4-carbon-high', confirm: 'mac-mini/new1' } }])
    await expect.element(page.getByRole('button', { name: 'Model: Gemini 4 Carbon (High)' })).toBeVisible()
    // The Antigravity chat's own composer is enabled, sends follow-up messages, and streams live transcript entries.
    await expect.element(page.getByText(/Transcript not live yet/)).not.toBeInTheDocument()
    const agyBox = page.getByRole('textbox', { name: 'Message Antigravity' })
    await expect.element(agyBox).toBeEnabled()
    await userEvent.fill(agyBox, 'second turn from composer')
    await userEvent.click(page.getByRole('button', { name: 'Send' }))
    await expect
      .poll(() => fakes.chats.prompts)
      .toEqual([
        { chat: 'mac-mini/new1', text: 'hello antigravity' },
        { chat: 'mac-mini/new1', text: 'second turn from composer' },
      ])
    fakes.chats.push('mac-mini/new1', [
      { type: 'user', id: 'agy:0', text: 'second turn from composer', cut: false },
      { type: 'assistant', id: 'agy:1:text', text: 'Streaming back from Antigravity!', cut: false },
    ])
    await expect.element(page.getByText('Streaming back from Antigravity!')).toBeVisible()
  })
})

// A stand-in for window.visualViewport that the test moves as iOS Safari does when its keyboard opens: the layout keeps
// its height, and only the visual viewport shrinks.
class FakeViewport extends EventTarget {
  height = document.documentElement.clientHeight
  width = document.documentElement.clientWidth
  offsetTop = 0
  offsetLeft = 0
  scale = 1
  move(height: number) {
    this.height = height
    this.dispatchEvent(new Event('resize'))
  }
}

function replaceVisualViewport(value: FakeViewport) {
  const own = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  Object.defineProperty(window, 'visualViewport', { configurable: true, value })
  onTestFinished(() => {
    if (own) Object.defineProperty(window, 'visualViewport', own)
    else Reflect.deleteProperty(window, 'visualViewport')
  })
}

/** A finger's tap: a touch press and release, then the click the browser sends after it. */
function tap(el: Element) {
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }))
  el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerType: 'touch' }))
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
}
