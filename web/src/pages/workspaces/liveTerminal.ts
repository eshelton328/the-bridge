// Live terminal store for a shell pane (`GET /api/chats/:chat/terminal` and
// `POST /api/chats/:chat/terminal/input`). Polls only while the shell pane is
// mounted and visible (`!hidden()`), keeping zero extra SSE connections open.
// Never logs or reports terminal output or typed input.
import { ErrorBody, TerminalInputRequest, TerminalResponse } from '@bridge/contract'
import { api } from '../../lib/api.ts'
import { registerReset } from '../../state/resetStores.ts'
import { liveReadTimeoutMs, readJson } from './liveWorkspaces.ts'

/** How often a visible shell pane refreshes its output from herdr, in ms. */
export const terminalPollMs = 600
/** How long an input POST may wait before timing out, in ms. */
export const terminalInputTimeoutMs = 10_000

export type TerminalView = {
  readonly loaded: boolean
  readonly text: string
  readonly revision: number
  readonly truncated: boolean
  readonly problem: string | undefined
}

export type TerminalSource = {
  readonly subscribe: (listener: () => void) => () => void
  readonly view: () => TerminalView
  readonly watch: () => () => void
  readonly sendInput: (input: TerminalInputRequest) => Promise<boolean>
  readonly retry: () => void
}

type ShellState = {
  readonly listeners: Set<() => void>
  shown: TerminalView
  watchers: number
  timer: ReturnType<typeof setInterval> | undefined
  reading: AbortController | undefined
  onVisible: (() => void) | undefined
  burstTimers: Set<ReturnType<typeof setTimeout>>
}

const initialView: TerminalView = {
  loaded: false,
  text: '',
  revision: -1,
  truncated: false,
  problem: undefined,
}

const shells = new Map<string, ShellState>()

registerReset(() => {
  for (const state of shells.values()) stopReads(state)
  shells.clear()
})

function stateOf(chat: string): ShellState {
  const existing = shells.get(chat)
  if (existing !== undefined) return existing
  const made: ShellState = {
    listeners: new Set(),
    shown: initialView,
    watchers: 0,
    timer: undefined,
    reading: undefined,
    onVisible: undefined,
    burstTimers: new Set(),
  }
  shells.set(chat, made)
  return made
}

function notify(state: ShellState, next: TerminalView): void {
  const prev = state.shown
  if (
    prev.loaded === next.loaded &&
    prev.text === next.text &&
    prev.revision === next.revision &&
    prev.truncated === next.truncated &&
    prev.problem === next.problem
  )
    return
  state.shown = next
  for (const listener of [...state.listeners]) listener()
}

const param = (chat: string) => ({ chat: encodeURIComponent(chat) })
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

function stopReads(state: ShellState): void {
  if (state.timer !== undefined) clearInterval(state.timer)
  state.timer = undefined
  if (state.onVisible !== undefined) document.removeEventListener('visibilitychange', state.onVisible)
  state.onVisible = undefined
  for (const t of state.burstTimers) clearTimeout(t)
  state.burstTimers.clear()
  state.reading?.abort()
  state.reading = undefined
}

async function read(chat: string, state: ShellState): Promise<void> {
  if (state.reading !== undefined || state.watchers === 0 || hidden()) return
  const reading = new AbortController()
  state.reading = reading
  let status: number
  let bodyText: string
  try {
    const res = await api.api.chats[':chat'].terminal.$get(
      { param: param(chat) },
      { init: { signal: AbortSignal.any([reading.signal, AbortSignal.timeout(liveReadTimeoutMs)]) } },
    )
    status = res.status
    bodyText = await res.text()
  } catch {
    if (state.reading === reading) state.reading = undefined
    if (reading.signal.aborted) return
    notify(state, { ...state.shown, problem: 'Terminal unreachable — retrying' })
    return
  }
  if (state.reading === reading) state.reading = undefined
  if (reading.signal.aborted) return
  if (status === 404) {
    stopReads(state)
    notify(state, { ...state.shown, loaded: true, problem: 'Shell pane closed' })
    return
  }
  if (status < 200 || status > 299) {
    const errBody = ErrorBody.safeParse(readJson(bodyText))
    const kind = errBody.success ? errBody.data.error.kind : `status ${String(status)}`
    notify(state, { ...state.shown, problem: `Terminal not live — ${kind}` })
    return
  }
  const parsed = TerminalResponse.safeParse(readJson(bodyText))
  if (!parsed.success) {
    notify(state, { ...state.shown, problem: 'Terminal not live — bad reply' })
    return
  }
  notify(state, {
    loaded: true,
    text: parsed.data.text,
    revision: parsed.data.revision,
    truncated: parsed.data.truncated,
    problem: undefined,
  })
}

function scheduleBurst(chat: string, state: ShellState): void {
  for (const ms of [80, 260, 600]) {
    const timer = setTimeout(() => {
      state.burstTimers.delete(timer)
      void read(chat, state)
    }, ms)
    state.burstTimers.add(timer)
  }
}

async function sendInput(chat: string, state: ShellState, request: TerminalInputRequest): Promise<boolean> {
  const checked = TerminalInputRequest.safeParse(request)
  if (!checked.success) return false
  try {
    const res = await api.api.chats[':chat'].terminal.input.$post(
      { param: param(chat), json: checked.data },
      { init: { signal: AbortSignal.timeout(terminalInputTimeoutMs) } },
    )
    if (res.status === 204) {
      scheduleBurst(chat, state)
      return true
    }
    const errBody = ErrorBody.safeParse(readJson(await res.text().catch(() => '')))
    const kind = errBody.success ? errBody.data.error.kind : `status ${String(res.status)}`
    notify(state, { ...state.shown, problem: `Input not sent — ${kind}` })
    return false
  } catch {
    notify(state, { ...state.shown, problem: 'Input not sent — unreachable' })
    return false
  }
}

/** Returns the live terminal source for shell chat `chat` (`<machine>/<local>`). */
export function terminalSourceOf(chat: string): TerminalSource {
  const state = stateOf(chat)
  return {
    subscribe: (listener) => {
      state.listeners.add(listener)
      return () => {
        state.listeners.delete(listener)
      }
    },
    view: () => state.shown,
    watch: () => {
      state.watchers += 1
      if (state.watchers === 1) {
        const onVisible = () => {
          if (!hidden()) void read(chat, state)
        }
        state.onVisible = onVisible
        document.addEventListener('visibilitychange', onVisible)
        state.timer = setInterval(() => void read(chat, state), terminalPollMs)
        void read(chat, state)
      }
      let stopped = false
      return () => {
        if (stopped) return
        stopped = true
        state.watchers -= 1
        if (state.watchers > 0) return
        stopReads(state)
      }
    },
    sendInput: (input) => sendInput(chat, state, input),
    retry: () => {
      notify(state, { ...state.shown, problem: undefined })
      void read(chat, state)
    },
  }
}
