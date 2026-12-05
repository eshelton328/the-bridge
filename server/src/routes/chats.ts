// /api/chats: the chats sub-app. GET /:chat/transcript returns the last
// entries of one chat's transcript, with its ID URL-encoded, checked
// against the contract. GET /:chat/transcript/events streams each change
// after it opens as server-sent events, as /api/events does. Both read
// only that chat's session. Transcript text goes only into a 200 body or
// an event, never into a log line or an ErrorBody (d-115).
// GET /:chat/skills returns the chat's "/" list: the built-in commands,
// then its skills by name and one-line description, never a path.
// POST /:chat/prompt sends the owner's prompt to that chat, with the path
// of each attached file below it, and POST
// /:chat/stop stops its work (slice W1); each answers 204. Both take only
// JSON, so a cross-site form cannot post. The prompt text goes to the
// port only, never into a log line or an ErrorBody. POST /:chat/input/clear
// empties the chat's input box (204); the text it removes goes nowhere.
// POST /:chat/uploads starts the upload of a file for that chat (slice
// W1b, routes/uploads.ts). POST /:chat/command types /compact or /clear
// into an idle Claude chat (slice W5, 204); the compact instructions go to
// the port only, as a prompt's text.
// POST /:chat/effort sets a Claude chat's effort for its session only, with Claude Code's effort keys (slice W10,
// 204). POST /:chat/focus, /:chat/zoom,
// /:chat/swap and /:chat/close change the chat's pane in its tab (slice W2,
// 204), POST /:chat/move puts it in another tab of its workspace (204), and POST /:chat/split puts a new shell pane beside it (201, its chat ID); a close must name the chat in its confirm, and never ends a chat
// that works or waits for the owner. POST / starts a Claude chat beside a chat or in a new tab (slice W3): 201 with
// its pane, chat and state, or 200 with the first answer for a create ID that started one before.
// POST /:chat/model restarts an idle Claude chat with a new model by resume (slice W10): 200 with the chat and its
// state, or 502 with `failed` and the session when the old chat ended and no new one resumed it. The confirm must
// name the chat. Settings from the chat's first command line that are not flags (environment variables) are not
// kept. While a restart runs, each POST to that chat is 409 `restarting`; while another POST to it is in progress, a
// restart is 409 `working`.
import {
  AgyModelsResponse,
  AnswerDialogRequest,
  PaneDialogResponse,
  ChatCommandRequest,
  ChatId,
  ChatSkillsResponse,
  ClearInputRequest,
  CloseChatRequest,
  RenameChatRequest,
  ErrorBody,
  FocusChatRequest,
  MoveChatRequest,
  MoveToWorkspaceRequest,
  MoveToWorkspaceResponse,
  maxCompactChars,
  maxPromptChars,
  maxTerminalInputChars,
  SendPromptRequest,
  SplitChatRequest,
  SplitChatResponse,
  StartUploadRequest,
  StartUploadResponse,
  StopChatRequest,
  SetEffortRequest,
  SwapChatsRequest,
  TerminalInputRequest,
  TerminalResponse,
  TranscriptChangedEvent,
  TranscriptQuery,
  TranscriptResponse,
  ZoomChatRequest,
  SendId,
  SendResultResponse,
  StartChatRequest,
  StartChatResponse,
  ForkChatRequest,
  RestartModelRequest,
  RestartModelResponse,
} from '@bridge/contract'
import type { Context } from 'hono'
import { Hono } from 'hono'
import { renameChat } from '../services/workspaces.ts'
import { bodyLimit } from 'hono/body-limit'
import { createMiddleware } from 'hono/factory'
import { type SSEStreamingApi, streamSSE } from 'hono/streaming'
import { type AppEnv, agentErrorBody, agentErrorJson, errorJson, internalMessage } from '../errors.ts'
import type { Logger } from '../logger.ts'
import type {
  AgentPort,
  AgentPortError,
  CancelOutcome,
  ClearOutcome,
  CloseOutcome,
  CommandOutcome,
  EffortOutcome,
  RestartOutcome,
  MoveOutcome,
  SwapOutcome,
  ZoomOutcome,
} from '../services/agentPort.ts'
import {
  answerDialog,
  clearInput,
  readDialog,
  readSkills,
  readTerminal,
  readTranscriptPage,
  sendCommand,
  sendTerminalInput,
  setEffort,
  stopChat,
} from '../services/chats.ts'
import type { UploadStore } from '../services/uploadStore.ts'
import { createSendResults, resultOf, type SendResults } from '../services/sendResults.ts'
import { createNewChats, type NewChats, type StartAnswer } from '../services/newChats.ts'
import { readAgyModels } from '../adapters/agyModels.ts'
import { createRestarts, type Restarts } from '../services/restarts.ts'
import { type FilePromptOutcome, sendPromptWithFiles, startUpload } from '../services/uploads.ts'
import { jsonBody, jsonOnly, queryOf, smallJson } from './jsonBody.ts'
import { ssePingMs } from './sse.ts'
import { storeFailed } from './uploads.ts'
import { connectTranscript } from '../services/transcriptEvents.ts'
import {
  closeChat,
  moveChat,
  moveToWorkspace,
  focusChat,
  splitChat,
  swapChats,
  zoomChat,
} from '../services/layoutWrites.ts'

const retryMs = 5_000

/**
 * A prompt body's limit: the longest prompt and its JSON. JSON can write each character as a 6-byte \\u escape,
 * which is more than its UTF-8 bytes (at most 4).
 */
const maxPromptBytes = maxPromptChars * 6 + 1024
/** The largest command body: the longest instructions with each character as a JSON escape, and room for the rest. */
const maxCommandBytes = maxCompactChars * 6 + 1024
/** The largest terminal input body: max literal text with JSON escapes, plus keys. */
const maxTerminalInputBytes = maxTerminalInputChars * 6 + 1024

const sendError = (stream: SSEStreamingApi, body: ErrorBody) =>
  stream.writeSSE({ event: 'error', data: JSON.stringify(ErrorBody.parse(body)) })

export function chatsRoutes(
  agents: AgentPort,
  log: Logger,
  uploads: UploadStore,
  sends: SendResults = createSendResults(),
  newChats: NewChats = createNewChats(agents),
  restarts: Restarts = createRestarts(agents),
) {
  const chatOf = (c: Context<AppEnv>) => ChatId.safeParse(c.req.param('chat'))
  const invalid = (c: Context<AppEnv>) =>
    errorJson(c, 'invalid-input', {
      message: 'the chat ID is not valid',
      issues: ['a chat ID is <machine>/<chat>, URL-encoded'],
    })
  const failed = (c: Context<AppEnv>, error: AgentPortError) => {
    log.warn('herdr call failed', { requestId: c.get('requestId'), reason: error.reason, detail: error.message })
    return agentErrorJson(c, error)
  }
  const notFound = (c: Context<AppEnv>) =>
    errorJson(c, 'not-found', { path: c.req.path, message: 'no chat has this ID' })
  /** The answer to a layout write: 204 when done; the chat's state when it cannot take it. */
  const wrote = (
    c: Context<AppEnv>,
    outcome: ZoomOutcome | SwapOutcome | MoveOutcome | CloseOutcome | 'notConfirmed',
  ) => {
    switch (outcome) {
      case 'done':
        return c.body(null, 204)
      case 'notFound':
        return notFound(c)
      case 'singlePane':
        return errorJson(c, 'chat-not-ready', { state: 'singlePane', message: 'the tab has only this pane' })
      case 'otherTab':
        return errorJson(c, 'chat-not-ready', { state: 'otherTab', message: 'the other chat is in another tab' })
      case 'sameTab':
        return errorJson(c, 'chat-not-ready', {
          state: 'sameTab',
          message: 'the chat is in this tab already; a swap moves it inside its tab',
        })
      case 'zoomedTab':
        return errorJson(c, 'chat-not-ready', { state: 'zoomedTab', message: 'the tab shows only one pane now' })
      case 'samePane':
        return errorJson(c, 'invalid-input', {
          message: 'a chat cannot swap with itself',
          issues: ['with: another chat of the same tab'],
        })
      case 'notConfirmed':
        return errorJson(c, 'invalid-input', {
          message: 'the confirm does not name this chat, so nothing closed',
          issues: ['confirm: the ID of the chat to close'],
        })
      case 'working':
        return errorJson(c, 'chat-not-ready', {
          state: 'working',
          message: 'the chat works now; close it when it is idle',
        })
      case 'needsYou':
        return errorJson(c, 'chat-not-ready', { state: 'needsYou', message: 'the chat waits for your answer' })
    }
  }
  /** The answer to a send or a stop: 204 when sent; the chat's state when it cannot take it. */
  const answer = (
    c: Context<AppEnv>,
    outcome: FilePromptOutcome | CancelOutcome | ClearOutcome | CommandOutcome | EffortOutcome,
  ) => {
    switch (outcome) {
      case 'sent':
      case 'set':
      case 'cleared':
        return c.body(null, 204)
      case 'notFound':
        return notFound(c)
      case 'shell':
        return errorJson(c, 'chat-not-ready', { state: 'shell', message: 'a shell chat takes no prompt' })
      case 'needsYou':
        return errorJson(c, 'chat-not-ready', { state: 'needsYou', message: 'the chat waits for your answer' })
      case 'inputNotEmpty':
        return errorJson(c, 'chat-not-ready', {
          state: 'inputNotEmpty',
          message: "the chat's input box holds text, so the prompt was not sent",
        })
      case 'inputUnreadable':
        return errorJson(c, 'chat-not-ready', {
          state: 'inputUnreadable',
          message: "the server cannot read the chat's input box, so the prompt was not sent; look at the chat",
        })
      case 'noAttachments':
        return errorJson(c, 'chat-not-ready', { state: 'noAttachments', message: 'this chat takes no file yet' })
      case 'badAttachment':
        return errorJson(c, 'upload-conflict', {
          message: 'a file is not a complete upload of this chat, so the prompt was not sent',
        })
      case 'notWorking':
        return errorJson(c, 'chat-not-ready', { state: 'notWorking', message: 'the chat has no work to stop' })
      case 'noCommands':
        return errorJson(c, 'chat-not-ready', {
          state: 'noCommands',
          message: 'the server sends no command or input clear to a Codex chat yet',
        })
      case 'working':
        return errorJson(c, 'chat-not-ready', {
          state: 'working',
          message: 'the chat works now; send the command when it is idle',
        })
      case 'effortNotConfirmed':
        return errorJson(c, 'chat-not-ready', {
          state: 'effortNotConfirmed',
          message: "the chat's screen did not show the new effort; look at the chat",
        })
      case 'notSubmitted':
        return errorJson(c, 'chat-not-ready', {
          state: 'notSubmitted',
          message: 'the chat did not take the prompt, so the server removed it; send it again',
        })
    }
  }

  /** The answer to a model restart's refusal; the chat and its state, or `failed`, come as JSON. */
  /** The answer to a start or a fork: 201 with the new chat, 200 with the first answer to its create ID, or why not. */
  const startAnswer = (c: Context<AppEnv>, answer: StartAnswer) => {
    switch (answer) {
      case 'notFound':
        return errorJson(c, 'not-found', { path: c.req.path, message: 'no chat or workspace has this ID' })
      case 'folderNotAllowed':
        return errorJson(c, 'chat-not-ready', {
          state: 'folderNotAllowed',
          message: 'the folder is not under the chat root',
        })
      case 'nameTaken':
        return errorJson(c, 'chat-not-ready', { state: 'nameTaken', message: 'another chat has this name' })
      case 'noSession':
        return errorJson(c, 'chat-not-ready', { state: 'noSession', message: 'the chat has no Claude session to fork' })
      case 'duplicateCreate':
        return errorJson(c, 'chat-not-ready', {
          state: 'duplicateCreate',
          message: 'a start with this create ID is in progress or failed; read the chat list',
        })
    }
    const body = StartChatResponse.parse(answer.started)
    return answer.again ? c.json(body, 200) : c.json(body, 201)
  }
  const refusedRestart = (
    c: Context<AppEnv>,
    outcome: Exclude<RestartOutcome | 'notConfirmed' | 'restarting' | 'busy', object>,
  ) => {
    switch (outcome) {
      case 'notConfirmed':
        return errorJson(c, 'invalid-input', {
          message: 'the confirm does not name this chat, so nothing restarted',
          issues: ['confirm: the ID of the chat to restart'],
        })
      case 'launchArgsUnknown':
        return errorJson(c, 'chat-not-ready', {
          state: 'launchArgsUnknown',
          message: "the chat's command line has a flag the server does not know; change the model on the Mac",
        })
      case 'skipsPermissions':
        return errorJson(c, 'chat-not-ready', {
          state: 'skipsPermissions',
          message: 'the chat skips permissions; change the model on the Mac',
        })
      case 'folderChanged':
        return errorJson(c, 'chat-not-ready', {
          state: 'folderChanged',
          message: 'the chat runs in another folder than its pane; change the model on the Mac',
        })
      case 'sameModel':
        return errorJson(c, 'chat-not-ready', { state: 'sameModel', message: 'the chat has this model already' })
      case 'restarting':
        return errorJson(c, 'chat-not-ready', { state: 'restarting', message: 'a restart of this chat runs now' })
      case 'busy':
        return errorJson(c, 'chat-not-ready', {
          state: 'working',
          message: 'another request to this chat is in progress; restart the chat after it ends',
        })
      case 'notFound':
      case 'shell':
      case 'needsYou':
      case 'noCommands':
      case 'working':
      case 'inputNotEmpty':
      case 'inputUnreadable':
        return answer(c, outcome)
    }
  }
  /** A restart ends the chat and starts it again: no other input reaches it until the restart ends. */
  /** A restart waits until no other POST to the chat is in progress, and the gate enters each one before its body. */
  const restartGate = createMiddleware<AppEnv>(async (c, next) => {
    const id = ChatId.safeParse(c.req.param('chat'))
    if (c.req.method !== 'POST' || !id.success || c.req.path.endsWith('/model')) {
      await next()
      return undefined
    }
    const end = restarts.enter(id.data)
    if (end === undefined)
      return errorJson(c, 'chat-not-ready', { state: 'restarting', message: 'a restart of this chat runs now' })
    try {
      await next()
    } finally {
      end()
    }
    return undefined
  })

  return new Hono<AppEnv>()
    .get('/agy-models', async (c) => c.json(AgyModelsResponse.parse({ models: await readAgyModels() }), 200))
    .use('/:chat/*', restartGate)
    .post('/:chat/model', smallJson, jsonOnly, jsonBody(RestartModelRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const { model, confirm } = c.req.valid('json')
      const done = await restarts.restart(id.data, model, confirm)
      if (!done.ok) return failed(c, done.error)
      if (typeof done.value === 'string') return refusedRestart(c, done.value)
      const body = RestartModelResponse.parse(done.value)
      return body.state === 'failed' ? c.json(body, 502) : c.json(body, 200)
    })
    .post('/', smallJson, jsonOnly, jsonBody(StartChatRequest), async (c) => {
      const started = await newChats.start(c.req.valid('json'))
      if (started.ok) return startAnswer(c, started.value)
      if (started.error.reason !== 'failed') return failed(c, started.error)
      // The brain's project list did not read: its code goes to the log only.
      log.error('projects read failed', { requestId: c.get('requestId'), code: started.error.code })
      return errorJson(c, 'internal', { message: internalMessage })
    })
    .post('/:chat/fork', smallJson, jsonOnly, jsonBody(ForkChatRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const forked = await newChats.fork(id.data, c.req.valid('json'))
      return forked.ok ? startAnswer(c, forked.value) : failed(c, forked.error)
    })
    .post(
      '/:chat/prompt',
      bodyLimit({
        maxSize: maxPromptBytes,
        onError: (c: Context<AppEnv>) =>
          errorJson(c, 'invalid-input', { message: 'the prompt is too long', issues: ['the body is too large'] }),
      }),
      jsonOnly,
      jsonBody(SendPromptRequest),
      async (c) => {
        const id = chatOf(c)
        if (!id.success) return invalid(c)
        const body = c.req.valid('json')
        const { sendId } = body
        if (sendId !== undefined && sends.begin(id.data, sendId) === 'duplicate')
          return errorJson(c, 'chat-not-ready', {
            state: 'duplicateSend',
            message: 'this send ID was used for this chat; read its result',
          })
        const sent = await sendPromptWithFiles(agents, uploads, id.data, body)
        if (sendId !== undefined) sends.finish(id.data, sendId, sent.ok ? resultOf(sent.value) : 'unknown')
        if (!sent.ok)
          return sent.error.from === 'agents' ? failed(c, sent.error.error) : storeFailed(c, log, sent.error.error)
        return answer(c, sent.value)
      },
    )
    .post('/:chat/uploads', smallJson, jsonOnly, jsonBody(StartUploadRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const started = await startUpload(agents, uploads, id.data, c.req.valid('json'))
      if (!started.ok)
        return started.error.from === 'agents'
          ? failed(c, started.error.error)
          : storeFailed(c, log, started.error.error)
      switch (started.value) {
        case 'notFound':
          return notFound(c)
        case 'shell':
          return errorJson(c, 'chat-not-ready', { state: 'shell', message: 'a shell chat takes no file' })
        case 'noAttachments':
          return errorJson(c, 'chat-not-ready', { state: 'noAttachments', message: 'this chat takes no file yet' })
        case 'tooLarge':
          return errorJson(c, 'too-large', { message: 'the file is larger than 1 GiB' })
        default:
          return c.json(StartUploadResponse.parse(started.value), 201)
      }
    })
    .post('/:chat/stop', smallJson, jsonOnly, jsonBody(StopChatRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const stopped = await stopChat(agents, id.data)
      return stopped.ok ? answer(c, stopped.value) : failed(c, stopped.error)
    })
    .post(
      '/:chat/command',
      bodyLimit({
        maxSize: maxCommandBytes,
        onError: (c: Context<AppEnv>) =>
          errorJson(c, 'invalid-input', { message: 'the command is too long', issues: ['the body is too large'] }),
      }),
      jsonOnly,
      jsonBody(ChatCommandRequest),
      async (c) => {
        const id = chatOf(c)
        if (!id.success) return invalid(c)
        const sent = await sendCommand(agents, id.data, c.req.valid('json'))
        return sent.ok ? answer(c, sent.value) : failed(c, sent.error)
      },
    )
    .post('/:chat/effort', smallJson, jsonOnly, jsonBody(SetEffortRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const set = await setEffort(agents, id.data, c.req.valid('json').effort)
      return set.ok ? answer(c, set.value) : failed(c, set.error)
    })
    .get('/:chat/dialog', async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const read = await readDialog(agents, id.data)
      if (!read.ok) return failed(c, read.error)
      if (read.value === 'notFound' || read.value === 'shell' || read.value === 'noCommands')
        return answer(c, read.value)
      return c.json(PaneDialogResponse.parse({ dialog: read.value }), 200)
    })
    .post('/:chat/dialog', smallJson, jsonOnly, jsonBody(AnswerDialogRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const { id: dialog, n } = c.req.valid('json')
      const sent = await answerDialog(agents, id.data, { id: dialog, n })
      if (!sent.ok) return failed(c, sent.error)
      // The dialog's ID and the option's number only: never its text.
      log.info('dialog answered', { requestId: c.get('requestId'), dialog, n, outcome: sent.value })
      if (sent.value !== 'dialogChanged') return answer(c, sent.value)
      return errorJson(c, 'chat-not-ready', {
        state: 'dialogChanged',
        message: 'the chat no longer shows that dialog or option, so nothing was sent; read the dialog again',
      })
    })
    .get('/:chat/terminal', async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const read = await readTerminal(agents, id.data)
      if (!read.ok) return failed(c, read.error)
      if (read.value === 'notFound') return notFound(c)
      if (read.value === 'notShell')
        return errorJson(c, 'chat-not-ready', { state: 'notShell', message: 'only a shell pane has a terminal view' })
      return c.json(TerminalResponse.parse(read.value), 200)
    })
    .post(
      '/:chat/terminal/input',
      bodyLimit({
        maxSize: maxTerminalInputBytes,
        onError: (c: Context<AppEnv>) =>
          errorJson(c, 'invalid-input', { message: 'the input is too long', issues: ['the body is too large'] }),
      }),
      jsonOnly,
      jsonBody(TerminalInputRequest),
      async (c) => {
        const id = chatOf(c)
        if (!id.success) return invalid(c)
        const sent = await sendTerminalInput(agents, id.data, c.req.valid('json'))
        if (!sent.ok) return failed(c, sent.error)
        if (sent.value === 'notFound') return notFound(c)
        if (sent.value === 'notShell')
          return errorJson(c, 'chat-not-ready', {
            state: 'notShell',
            message: 'only a shell pane takes terminal input',
          })
        return c.body(null, 204)
      },
    )
    .post('/:chat/focus', smallJson, jsonOnly, jsonBody(FocusChatRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const done = await focusChat(agents, id.data)
      return done.ok ? wrote(c, done.value) : failed(c, done.error)
    })
    .post('/:chat/zoom', smallJson, jsonOnly, jsonBody(ZoomChatRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const done = await zoomChat(agents, id.data, c.req.valid('json').zoomed)
      return done.ok ? wrote(c, done.value) : failed(c, done.error)
    })
    .post('/:chat/swap', smallJson, jsonOnly, jsonBody(SwapChatsRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const done = await swapChats(agents, id.data, c.req.valid('json').with)
      return done.ok ? wrote(c, done.value) : failed(c, done.error)
    })
    .post('/:chat/move', smallJson, jsonOnly, jsonBody(MoveChatRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const done = await moveChat(agents, id.data, c.req.valid('json'))
      return done.ok ? wrote(c, done.value) : failed(c, done.error)
    })
    .post('/:chat/workspace', smallJson, jsonOnly, jsonBody(MoveToWorkspaceRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const moved = await moveToWorkspace(agents, id.data, c.req.valid('json'))
      if (!moved.ok) return failed(c, moved.error)
      switch (moved.value) {
        case 'notFound':
          return errorJson(c, 'not-found', { path: c.req.path, message: 'no such chat or workspace' })
        case 'sameWorkspace':
          return errorJson(c, 'chat-not-ready', { state: 'sameWorkspace', message: 'the chat is in this workspace' })
        case 'working':
          return errorJson(c, 'chat-not-ready', {
            state: 'working',
            message: 'the chat works now; move it when it is idle',
          })
        case 'needsYou':
          return errorJson(c, 'chat-not-ready', { state: 'needsYou', message: 'the chat waits for your answer' })
        case 'holdsServer':
          return errorJson(c, 'chat-not-ready', {
            state: 'holdsServer',
            message: 'the workspace holds the server or the coordinator chat',
          })
        default: {
          const { from, to, sourceClosed } = moved.value
          return c.json(MoveToWorkspaceResponse.parse({ chat: id.data, pane: { from, to }, sourceClosed }), 200)
        }
      }
    })
    .post('/:chat/split', smallJson, jsonOnly, jsonBody(SplitChatRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const split = await splitChat(agents, id.data, c.req.valid('json').direction)
      if (!split.ok) return failed(c, split.error)
      if (split.value === 'notFound') return notFound(c)
      return c.json(SplitChatResponse.parse(split.value), 201)
    })
    .post('/:chat/rename', smallJson, jsonOnly, jsonBody(RenameChatRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const done = await renameChat(agents, id.data, c.req.valid('json').name)
      if (!done.ok) return failed(c, done.error)
      return done.value === 'notFound' ? notFound(c) : c.body(null, 204)
    })
    .post('/:chat/close', smallJson, jsonOnly, jsonBody(CloseChatRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const done = await closeChat(agents, id.data, c.req.valid('json').confirm)
      return done.ok ? wrote(c, done.value) : failed(c, done.error)
    })
    .post('/:chat/input/clear', smallJson, jsonOnly, jsonBody(ClearInputRequest), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const cleared = await clearInput(agents, id.data)
      return cleared.ok ? answer(c, cleared.value) : failed(c, cleared.error)
    })
    .get('/:chat/transcript', queryOf(TranscriptQuery), async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const read = await readTranscriptPage(agents, id.data, c.req.valid('query'))
      if (!read.ok) return failed(c, read.error)
      if (read.value === null) return notFound(c)
      if (read.value === 'entryNotFound')
        return errorJson(c, 'chat-not-ready', {
          state: 'entryNotFound',
          message: 'the chat has no entry with this ID; read the newest page again',
        })
      return c.json(TranscriptResponse.parse(read.value), 200)
    })
    .get('/:chat/sends/:send', (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const send = SendId.safeParse(c.req.param('send'))
      const result = send.success ? sends.get(id.data, send.data) : undefined
      if (result === undefined)
        return errorJson(c, 'not-found', { path: c.req.path, message: 'the server keeps no result of this send' })
      return c.json(SendResultResponse.parse({ result }), 200)
    })
    .get('/:chat/skills', async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const read = await readSkills(agents, id.data)
      if (!read.ok) return failed(c, read.error)
      if (read.value === null) return notFound(c)
      return c.json(ChatSkillsResponse.parse(read.value), 200)
    })
    .get('/:chat/transcript/events', async (c) => {
      const id = chatOf(c)
      if (!id.success) return invalid(c)
      const requestId = c.get('requestId')
      // Events wait here until the stream is open.
      let deliver: ((event: TranscriptChangedEvent) => void) | undefined
      let endStream: ((error: AgentPortError) => void) | undefined
      let goneStream: (() => void) | undefined
      const waiting: TranscriptChangedEvent[] = []
      let ended: AgentPortError | undefined
      let left = false
      const connected = await connectTranscript(agents, id.data, {
        send: (event) => {
          if (deliver) deliver(event)
          else waiting.push(event)
        },
        end: (error) => {
          if (endStream) endStream(error)
          else ended = error
        },
        gone: () => {
          if (goneStream) goneStream()
          else left = true
        },
      })
      if (!connected.ok) return failed(c, connected.error)
      const stop = connected.value
      if (stop === null) return notFound(c)
      return streamSSE(c, async (stream) => {
        let finish: () => void = () => undefined
        const closed = new Promise<void>((resolve) => {
          finish = resolve
        })
        const done = () => {
          clearInterval(ping)
          stop()
          finish()
        }
        const ping = setInterval(() => {
          void stream.write(': ping\n\n')
        }, ssePingMs)
        stream.onAbort(done)
        const write = (event: TranscriptChangedEvent) => {
          const checked = TranscriptChangedEvent.parse(event)
          void stream.writeSSE({ event: checked.type, id: String(checked.seq), data: JSON.stringify(checked) })
        }
        const fail = (error: AgentPortError) => {
          log.warn('event stream ended', { requestId, reason: error.reason, detail: error.message })
          void sendError(stream, agentErrorBody(error, requestId)).finally(done)
        }
        // The chat has left the list (after /clear its pane has a new chat ID): one not-found error, then the end.
        const leave = () => {
          log.info('event stream ended', { requestId, reason: 'notFound' })
          void sendError(stream, {
            error: { kind: 'not-found', message: 'no chat has this ID', path: c.req.path, requestId },
          }).finally(done)
        }
        try {
          await stream.writeSSE({ event: 'open', data: '{}', retry: retryMs })
          if (stream.aborted || stream.closed) {
            done()
            return
          }
          for (const event of waiting.splice(0)) write(event)
          deliver = write
          endStream = fail
          goneStream = leave
          if (ended) fail(ended)
          else if (left) leave()
        } catch (err) {
          log.error('event stream error', { requestId, err })
          await sendError(stream, { error: { kind: 'internal', message: internalMessage, requestId } })
          done()
          return
        }
        await closed
      })
    })
}
