// A live Claude chat's Send and Stop (W1): `POST /api/chats/:chat/prompt`
// with `{ text }` and `POST /api/chats/:chat/stop` with `{}`, each answering
// 204 with no body. The prompt reaches the transcript through the
// transcript stream (liveTranscript.ts), and the chat's status through the
// workspace events (liveWorkspaces.ts), so a 204 is all the page reads.
//
// It sits in lib so another page can use it (Quick chat, NCC-129); the page
// passes its report() as `fault`.
//
// A miss gives the composer one quiet line, by kind, as the transcript's
// line says "Transcript not live — <kind>": "Not sent — <kind>" or
// "Not stopped — <kind>", with Retry when the same request may work later (a
// 5xx, no answer, a timeout, a 429). A chat that waits for an answer in its
// terminal (409 `chat-not-ready` needsYou) and a chat that is gone (404)
// say so. A send to a chat whose terminal input holds text (409
// inputNotEmpty, W1-3: after a Stop, Claude Code puts the stopped prompt
// back there) asks the owner to clear it, with no
// Retry and no report, and offers "Clear the terminal input": `POST
// /api/chats/:chat/input/clear` with `{}` to the same chat, which answers 204
// once the input is empty (R28 part B); its misses say "Not cleared — …". A
// send that Claude Code did not take (409 notSubmitted: the server typed it
// and removed it again) says so, with Retry and no report. A send, a command
// or a clear whose chat input box the server cannot find on the screen (409
// inputUnreadable: a dialog, or a box it does not know; backend #339) sent
// nothing and says "cannot read this chat's input box. Look at the chat on
// the Mac.", with no Retry, no offer to clear and no report: it is a state of
// the chat, not a fault. A Stop that finds the chat not working (409
// notWorking) is quiet: the chat stopped already. `fault` gets a ChatSendMissError for a 5xx and
// for an answer the page does not expect, with the action, the miss's kind
// and the HTTP status only: never the message text, the chat ID or the
// server's message. The requests go through the typed RPC client (backend
// #297), which puts the chat ID in the path as it is, so it is URL-encoded
// here, once.
//
// W1b: a send names the chat's complete uploads, in the order of its chips,
// and may have no text when it has a file. A 409 upload-conflict (a file the
// server no longer has as complete for this chat) sends nothing, says so
// and is not reported; the page fails those chips, and their Retry starts
// each file again (backend #309).
//
// W5: a live Claude chat's /compact and /clear (`POST /api/chats/:chat/command`
// with the contract's `ChatCommandRequest`, actions `compact` and
// `clearContext`) answer the same way, with their own lead: "Not compacted —
// chat is working" (409 `working`), "Not cleared — chat waits for an answer in
// the terminal" (409 `needsYou`). A command to a chat whose terminal input
// holds text asks the owner to clear it and offers the same "Clear the
// terminal input" as a send; no Retry and no report. The instructions of a
// /compact go to the chat only, never into a line or a report, as a prompt's
// text.
import {
  ChatCommandRequest,
  ClearInputRequest,
  ErrorBody,
  type SendResult,
  SendPromptRequest,
  SendResultResponse,
  StopChatRequest,
  type UploadId,
} from '@bridge/contract'
import { api } from './api.ts'
import { readJson } from './startChat.ts'

/**
 * How long the live read waits for the server, in ms: the owner's decision under d-101, 8 s, as a read over the
 * tailnet takes under 1 s.
 */
export const liveReadTimeoutMs = 8000

/** Where a miss goes: the page's report(), with its source. */
type Fault = (error: Error, source: 'live') => void

/**
 * What a send or a stop gives the composer: `true` once it went through; `false` when it missed and the caller
 * reported it or there is nothing to say; else the line to show under the composer, with Retry when `retry`.
 */
export type ComposerAnswer =
  | boolean
  | {
      readonly line: string
      readonly retry: boolean
      /**
       * Empties the terminal input of the chat that refused the send, the one the line was made for: `true` once it is
       * empty, else the line of the miss. Only a send's line has it.
       */
      readonly clearInput?: (() => Promise<ComposerAnswer>) | undefined
      /** The server refused the send's files (409 upload-conflict): the page fails their chips. */
      readonly uploadConflict?: boolean
      /** No answer came (the request failed or timed out): the server may have taken it. */
      readonly noAnswer?: boolean
    }

/** What the page posts: a send, a stop, a clear of the terminal input, or a /compact or /clear (W5). */
type Action = 'send' | 'stop' | 'clear' | 'compact' | 'clearContext'

/** A send, a stop, a clear or a command that missed, for report(): the action, the kind and the status, and nothing else. */
class ChatSendMissError extends Error {
  readonly miss: string

  constructor(action: Action, kind: string, status: number | undefined) {
    super(`A chat ${action} missed: ${kind}${status === undefined ? '' : ` ${String(status)}`}`)
    this.name = 'ChatSendMissError'
    this.miss = kind
  }
}

/** The line's words for a chat whose input box the server cannot find on the screen (409 inputUnreadable). */
const inputUnreadableText = "cannot read this chat's input box. Look at the chat on the Mac."

/** The send line's words for a chat whose terminal input holds text. */
const inputNotEmptyText = "clear the text in the chat's terminal input, then send"

const lead: Record<Action, string> = {
  send: 'Not sent',
  stop: 'Not stopped',
  clear: 'Not cleared',
  compact: 'Not compacted',
  clearContext: 'Not cleared',
}

/** The composer's line for a miss of `kind`, with Retry when `retry`. */
const line = (action: Action, text: string, retry: boolean): Exclude<ComposerAnswer, boolean> => ({
  line: `${lead[action]} — ${text}`,
  retry,
})

/** The answer of a miss the page does not expect: reported, with its kind and status, and a line with no Retry. */
function unexpected(fault: Fault, action: Action, kind: string, status: number | undefined): ComposerAnswer {
  fault(new ChatSendMissError(action, kind, status), 'live')
  return line(action, kind, false)
}

/** What the composer shows for an answer that is not 204; a send's inputNotEmpty line offers `clear`. */
async function missOf(
  fault: Fault,
  action: Action,
  res: Response,
  clear: (() => Promise<ComposerAnswer>) | undefined,
): Promise<ComposerAnswer> {
  const parsed = ErrorBody.safeParse(readJson(await res.text()))
  if (!parsed.success) {
    // A 5xx with no error body is the Vite proxy or `tailscale serve` answering for a server that is down.
    if (res.status >= 500) {
      fault(new ChatSendMissError(action, 'unreachable', res.status), 'live')
      return line(action, 'unreachable', true)
    }
    return unexpected(fault, action, res.ok ? 'bad-reply' : 'status', res.status)
  }
  const error = parsed.data.error
  switch (error.kind) {
    case 'chat-not-ready':
      if (error.state === 'needsYou') return line(action, 'chat waits for an answer in the terminal', false)
      if (error.state === 'inputUnreadable') return line(action, inputUnreadableText, false)
      if (action === 'send' && error.state === 'inputNotEmpty')
        return { ...line(action, inputNotEmptyText, false), clearInput: clear }
      if (action === 'clear' && error.state === 'inputNotEmpty') return line(action, 'the text is still there', false)
      if (error.state === 'inputNotEmpty')
        return {
          ...line(action, "clear the text in the chat's terminal input, then try again", false),
          clearInput: clear,
        }
      if (action === 'send' && error.state === 'notSubmitted')
        return line(action, 'the chat did not take the message', true)
      // A command to a chat that started work after the menu showed it idle or done.
      if (error.state === 'working') return line(action, 'chat is working', false)
      // A Stop of a chat that is not working: it stopped already.
      if (action === 'stop' && error.state === 'notWorking') return false
      if (error.state === 'noAttachments') return line(action, 'this chat takes no files', false)
      // A model restart of the chat runs (W10): the server takes no other input meanwhile.
      if (error.state === 'restarting') return line(action, 'the chat is restarting', false)
      return line(action, 'chat not ready', false)
    case 'not-found':
      return line(action, 'chat gone', false)
    case 'herdr-unavailable':
    case 'herdr-bad-reply':
    case 'internal':
      fault(new ChatSendMissError(action, error.kind, res.status), 'live')
      return line(action, error.kind, true)
    case 'too-many-requests':
      return line(action, error.kind, true)
    case 'forbidden':
      return line(action, error.kind, false)
    case 'invalid-input':
      // The composer sends, and the line clears, only a body the contract takes, so the server's refusal is a bug.
      return unexpected(fault, action, error.kind, res.status)
    case 'upload-conflict':
      // A send names a file that is not a complete upload of this chat: the page fails its chips.
      if (action === 'send')
        return { line: `${lead.send} — retry the files that failed`, retry: false, uploadConflict: true }
      return unexpected(fault, action, error.kind, res.status)
    case 'too-large':
    case 'unsupported-media':
    case 'storage-full':
    case 'inbox-read-only':
    case 'qa-not-ready':
    case 'architecture-busy':
    case 'linear-bad-reply':
    case 'linear-unavailable':
    case 'project-not-ready':
    case 'brain-busy':
    case 'idea-not-parked':
    case 'workspace-not-ready':
      // Only an upload, an Inbox or a QA action gets these kinds, never a send, a stop, a clear or a command.
      return unexpected(fault, action, error.kind, res.status)
  }
}

/** Posts with `call` and gives the composer's answer: `true` on 204. */
async function post(
  fault: Fault,
  action: Action,
  call: (signal: AbortSignal) => Promise<Response>,
  clear?: () => Promise<ComposerAnswer>,
): Promise<ComposerAnswer> {
  const signal = AbortSignal.timeout(liveReadTimeoutMs)
  let res: Response
  try {
    res = await call(signal)
  } catch {
    // fetch rejects when no answer comes in time, or when the server or the tailnet cannot be reached.
    return { ...line(action, signal.aborted ? 'timeout' : 'unreachable', true), noAnswer: true }
  }
  if (res.status === 204) return true
  try {
    return await missOf(fault, action, res, clear)
  } catch {
    // The connection dropped while the error body came.
    return { ...line(action, signal.aborted ? 'timeout' : 'unreachable', true), noAnswer: true }
  }
}

/**
 * Sends `text` with the complete uploads `attachments` to the live chat `chat` (its server ID), as the send `sendId`. A
 * body the contract refuses is not sent: the composer stops it first, so this answers `false` with no line.
 */
export function sendPrompt(
  chat: string,
  text: string,
  attachments: readonly UploadId[],
  sendId: string | undefined,
  fault: Fault,
): Promise<ComposerAnswer> {
  const body = SendPromptRequest.safeParse({
    text,
    ...(attachments.length === 0 ? {} : { attachments }),
    ...(sendId === undefined ? {} : { sendId }),
  })
  if (!body.success) return Promise.resolve(false)
  return post(
    fault,
    'send',
    (signal) =>
      api.api.chats[':chat'].prompt.$post(
        { param: { chat: encodeURIComponent(chat) }, json: body.data },
        { init: { signal } },
      ),
    // The line that asks the owner to clear the terminal input clears the chat this send went to, and no other.
    () => clearInput(chat, fault),
  )
}

/** Empties the terminal input of the live chat `chat` (its server ID): `true` once the server says it is empty. */
export function clearInput(chat: string, fault: Fault): Promise<ComposerAnswer> {
  const json = ClearInputRequest.parse({})
  return post(fault, 'clear', (signal) =>
    api.api.chats[':chat'].input.clear.$post({ param: { chat: encodeURIComponent(chat) }, json }, { init: { signal } }),
  )
}

/** Stops the live chat `chat` (its server ID). */
export function stopChat(chat: string, fault: Fault): Promise<ComposerAnswer> {
  const json = StopChatRequest.parse({})
  return post(fault, 'stop', (signal) =>
    api.api.chats[':chat'].stop.$post({ param: { chat: encodeURIComponent(chat) }, json }, { init: { signal } }),
  )
}

/**
 * Sends `/compact`, with the owner's instructions if any, or `/clear` to the live chat `chat` (its server ID). A
 * request the contract refuses is not sent: the dialog stops it first, so this answers `false` with no line. A chat
 * whose terminal input holds text gets a line that can clear it (`clearInput`).
 */
export function sendCommand(chat: string, command: ChatCommandRequest, fault: Fault): Promise<ComposerAnswer> {
  const body = ChatCommandRequest.safeParse(command)
  if (!body.success) return Promise.resolve(false)
  return post(
    fault,
    body.data.command === 'compact' ? 'compact' : 'clearContext',
    (signal) =>
      api.api.chats[':chat'].command.$post(
        { param: { chat: encodeURIComponent(chat) }, json: body.data },
        { init: { signal } },
      ),
    () => clearInput(chat, fault),
  )
}

/**
 * What became of the send `sendId` to the live chat `chat` (its server ID): its result, `gone` when the server keeps
 * none (404: a restart, or older than `sendResultMs`), or `failed` when the read got no answer it can use, to try
 * again later. Nothing goes to report().
 */
export async function readSendResult(chat: string, sendId: string): Promise<SendResult | 'gone' | 'failed'> {
  try {
    const res = await api.api.chats[':chat'].sends[':send'].$get(
      { param: { chat: encodeURIComponent(chat), send: encodeURIComponent(sendId) } },
      { init: { signal: AbortSignal.timeout(liveReadTimeoutMs) } },
    )
    if (res.status === 404) return 'gone'
    if (!res.ok) return 'failed'
    return SendResultResponse.parse(await res.json()).result
  } catch {
    // No answer in time, a reply the contract refuses, or a body that is not JSON.
    return 'failed'
  }
}
