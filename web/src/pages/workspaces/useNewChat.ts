// New chat on the live page (W3): the form's Start chat posts `POST
// /api/chats` (lib/startChat.ts) and the page opens the new chat once the
// workspace list shows it, matched by its pane.
//
// Each Start chat is a new start with a new create ID; Retry after a miss
// sends the same start, with the same create ID, so the server starts no
// second chat. Start chat is off while the start runs, and the form says
// "Starting…" until the chat opens. A start that answers `ready` or
// `needsYou` opens the chat when the list shows its pane (`workspaces.changed`
// brings it; the page reads the list once more itself); one that answers
// `starting`, or a `duplicateCreate` (the page has no pane then: the chat is
// the one the workspace did not list when the start began, with the name
// asked for), waits for the list to show it ready or needing the owner. The
// page reads no list in a loop. The chat opens as a tap on its row opens it,
// full screen on the phone; on the desktop the workbench shows its tab,
// while herdr's active tab and pane stay as they were. A ready chat gets the
// first message through the composer's send, with a new send ID; a chat that
// needs the owner gets the line "This chat needs you on the Mac" and the
// message in its composer. Cancel ends the wait: nothing opens and nothing is
// sent. Only lib/startChat.ts's fault goes to report() here, by
// kind and status, never a name or a message.
import { ChatName, StartChatRequest } from '@bridge/contract'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { report } from '../../errors/reporter.ts'
import type { DraftBook } from './blocks/draftBook.ts'
import type { NewChatStarter, NewChatValues } from './blocks/newChatStart.ts'
import type { ComposerAnswer } from './blocks/useComposerActions.ts'
import { newSendId } from './draftStorage.ts'
import { showNotice } from './livePending.ts'
import { listedChats, openListedChat } from './openListedChat.ts'
import type { WorkspacesData, WorkspacesUi } from './types.ts'

/** One start: its request (with its create ID), the workspace, the first message, and the panes listed before it. */
type Attempt = {
  readonly request: StartChatRequest
  readonly workspace: string
  readonly message: string
  readonly known: ReadonlySet<string>
}

/** A start that answered: its pane when the answer named one, and whether the answer said the chat was ready. */
type Follow = { readonly attempt: Attempt; readonly pane?: string | undefined; readonly ready: boolean }

const nameRule = 'Start with a small letter, then small letters, digits, - or _ (32 at most)'
/** The line under the composer of a chat the page started or forked that waits for the owner on the Mac. */
export const needsYouLine = 'This chat needs you on the Mac'

export type NewChatDeps = {
  /** The data the screen draws: a tab the workbench follows is `active` in it (shownTabs.ts). */
  readonly data: WorkspacesData
  /** Herdr's own tabs, before the page's shown tabs: herdr's active tab is `active` in them. */
  readonly herdrTabs: WorkspacesData['liveTabs']
  /** Whether the form is open: closing it ends the start (Cancel). */
  readonly open: boolean
  readonly ui: () => WorkspacesUi
  readonly change: (change: Partial<WorkspacesUi>) => void
  /** The composer's send of a chat, by its pane id. */
  readonly send: (chat: string, text: string) => Promise<ComposerAnswer>
  readonly drafts: DraftBook
  /** Reads the workspace list again. */
  readonly readList: () => void
}

export function useNewChat(enabled: boolean, deps: NewChatDeps): NewChatStarter | undefined {
  const depsRef = useRef(deps)
  useLayoutEffect(() => {
    depsRef.current = deps
  })
  const attemptRef = useRef<Attempt | undefined>(undefined)
  const followRef = useRef<Follow | undefined>(undefined)

  /** Opens the followed chat once the list shows it ready or needing the owner, and sends its first message. */
  const resolve = useCallback(() => {
    const follow = followRef.current
    const { data, herdrTabs, ui, change, send, drafts } = depsRef.current
    if (follow === undefined) return
    if (ui().newChatOpen !== true) {
      followRef.current = undefined
      return
    }
    const { attempt } = follow
    const name = attempt.request.name
    const hit = listedChats(data).find(({ chat, workspace }) =>
      follow.pane === undefined
        ? workspace === attempt.workspace &&
          chat.pane !== undefined &&
          !attempt.known.has(chat.pane) &&
          (name === undefined || chat.title === name)
        : chat.pane === follow.pane,
    )
    if (hit === undefined) return
    const open = openListedChat(data, herdrTabs, ui(), hit, follow.ready)
    if (open === undefined) return
    followRef.current = undefined
    attemptRef.current = undefined
    change({ ...open.change, newChatOpen: false, newChatStart: null, newChatBeside: null })
    const { liveChat, needsYou } = open
    const message = attempt.message
    if (needsYou) {
      showNotice(liveChat, { line: needsYouLine, retry: false })
      if (message !== '') drafts.restore(hit.chat.id, message)
      return
    }
    if (message === '') return
    const deliver =
      hit.chat.kind === 'claude'
        ? send(hit.chat.id, message)
        : import('../../lib/chatSend.ts').then((live) => live.sendPrompt(liveChat, message, [], newSendId(), report))
    void deliver.then((answer) => {
      if (answer === true) return
      drafts.restore(hit.chat.id, message)
      if (typeof answer === 'object') showNotice(liveChat, { line: answer.line, retry: false })
    })
  }, [])

  // Each list and layout read may bring the followed chat.
  useEffect(() => {
    resolve()
  }, [deps.data, resolve])

  // Cancel ends the start: an answer that comes later opens nothing and sends nothing, even in a form opened again.
  useEffect(() => {
    if (deps.open) return
    attemptRef.current = undefined
    followRef.current = undefined
  }, [deps.open])

  const run = useCallback(
    (attempt: Attempt) => {
      const { change, readList } = depsRef.current
      change({ newChatStart: { busy: true } })
      void import('../../lib/startChat.ts')
        .then((live) => live.startChat(attempt.request, report))
        .then(
          (answer) => {
            // Cancel, or another start, ended this one.
            if (attemptRef.current !== attempt) return
            const { change: set } = depsRef.current
            switch (answer.kind) {
              case 'started': {
                const { pane, chat, state } = answer.started
                followRef.current = { attempt, pane, ready: state === 'ready' && chat !== undefined }
                readList()
                resolve()
                return
              }
              case 'duplicateCreate':
                followRef.current = { attempt, ready: false }
                readList()
                resolve()
                return
              case 'nameTaken':
                attemptRef.current = undefined
                set({ newChatStart: { nameError: 'Another chat has this name' } })
                return
              case 'gone':
                attemptRef.current = undefined
                set({ newChatStart: { line: 'That chat or workspace is gone' } })
                readList()
                return
              case 'miss':
                set({ newChatStart: { line: answer.line, retry: answer.retry } })
            }
          },
          (error: unknown) => {
            report(error, 'handler')
            if (attemptRef.current === attempt) depsRef.current.change({ newChatStart: null })
          },
        )
    },
    [resolve],
  )

  const start = useCallback(
    (values: NewChatValues) => {
      const { data, ui, change } = depsRef.current
      const now = ui()
      if (now.newChatStart?.busy === true) return
      const typed = values.name.trim()
      if (typed !== '' && !ChatName.safeParse(typed).success) {
        change({ newChatStart: { nameError: nameRule } })
        return
      }
      const machine = data.liveMachine ?? ''
      // A blank name gets a random one here, so the page knows the chat by its name when the server's answer is lost
      // (duplicateCreate): another chat that starts in the workspace meanwhile has another name.
      const name = typed === '' ? `chat-${newSendId().slice(0, 6)}` : typed
      const beside =
        now.newChatBeside !== null && now.newChatBeside !== undefined && values.workspace === now.newChatWorkspace
          ? now.newChatBeside
          : undefined
      const kind = values.kind === 'agy' ? 'agy' : 'claude'
      const request = StartChatRequest.safeParse({
        kind,
        name,
        ...(kind === 'claude' && values.model !== 'default' ? { model: values.model } : {}),
        place:
          beside === undefined
            ? { in: 'tab', workspace: `${machine}/${values.workspace}` }
            : { in: 'split', beside: `${machine}/${beside}`, direction: 'row' },
        // A new create ID for each Start chat; Retry keeps it.
        createId: newSendId(),
      })
      if (!request.success) {
        change({ newChatStart: { line: 'Could not start the chat' } })
        return
      }
      const known = new Set(listedChats(data).flatMap(({ chat }) => (chat.pane === undefined ? [] : [chat.pane])))
      const attempt = { request: request.data, workspace: values.workspace, message: values.message.trim(), known }
      attemptRef.current = attempt
      followRef.current = undefined
      run(attempt)
    },
    [run],
  )

  const retry = useCallback(() => {
    const attempt = attemptRef.current
    if (attempt !== undefined && depsRef.current.ui().newChatStart?.busy !== true) run(attempt)
  }, [run])

  const starter = useMemo(() => ({ start, retry }), [start, retry])
  return enabled ? starter : undefined
}
