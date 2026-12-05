// The Workspaces page's connected entry: the only component of the page that
// reads the router and stores. It merges the loaded state with what the owner
// changed in it (the page store), passes everything to the screen as props,
// and goes to the page the owner picks in the rail, the phone's tab bar or its
// More drawer. When it reads the live source in development (its home, or
// `?source=live`, d-117) it watches the server's events while it shows
// (liveWorkspaces.ts) and loads its state again when they change it, and the
// live-unavailable notice's Retry loads it again; each live chat pane reads
// its transcript while it shows (useLiveTranscripts.ts); a build has no live code. A live Claude chat's Send and
// Stop go to the server (lib/chatSend.ts, W1), to the chat whose composer sent them, as does a clear of its terminal
// input (R28 part B); any other chat's Send goes to the
// page store's `send`, and a failed send is reported. A failed send keeps the composer's draft. A live Claude chat's
// files upload as the owner adds them (useLiveUploads.ts, W1b), and its send names the ones ready, in the chips'
// order: a send that goes through takes them out of the composer, and a 409 upload-conflict fails them.
// A live Claude chat's send shows at once as a pending bubble with its file chips, until the transcript stream brings
// its entry; a miss removes it, and the composer puts the text back (useLivePending.ts, livePending.ts). Each send has
// a new send ID and is kept beside the drafts until its answer or its entry comes, so a reload meanwhile reads its result
// and puts the text back when it did not reach the chat (keptSends.ts, backend #369).
// The composer drafts are saved in sessionStorage as they change and read
// back on load, so Reload app keeps them; a sent chat's draft leaves it
// (draftStorage.ts). They live in a draft book (blocks/draftBook.ts), so a keystroke never renders this page (R28).
// Every reply's Copy, sample or live, writes the clipboard
// here through copyText, and its button shows Copied or Copy failed; a fault
// is reported with the clipboard's error only, never the reply's text (audit P-4).
// A live Claude chat's /compact and /clear go to the server from their dialog (lib/chatSend.ts, W5). When a live chat's ID
// changes on its pane (/clear, from the page or the terminal), the owner's changes move to the new ID before the page
// draws the new list (paneFollow.ts): the open chat stays open, now the new one, with an empty composer.
// A live chat's focus, zoom, swap, close, split and move go to the server (useLayoutWrites.ts, W2), and the page waits
// for the layout read after `layout.changed` to move a pane. A move of the open pane to another tab shows that tab
// once the layout read has the chat there (W2d, `shownTabs.ts`). New chat starts a live Claude chat and opens it once
// the workspace list shows it (useNewChat.ts, W3). A live Claude chat's model chip picks its effort for the session
// (useLiveEffort.ts, W10), through the server's effort route only, never by sending /effort. The same chip restarts
// the chat with another model by resume (useLiveModel.ts), never by sending /model: while the restart runs the chat's
// composer is off, and a restart that ended the chat and started none opens a dialog with the command to resume it.
// A live workspace's rename, a live chat's rename (herdr's pane label) and the workspaces' order go to the server one
// at a time and show from the list read after `workspaces.changed` (useWorkspaceEdits.ts, reviews R41, R42). A live
// Claude chat's Fork is one of those edits (backend #443), and its new chat opens once the list shows it
// (useForkedChat.ts), and so is New workspace (W4), whose workspace opens once the list shows it. A live Claude chat's Side chat asks its questions of a copy of the chat's session and streams
// each answer (useSideChats.ts, backend #460): the page draws the side chat of `ui.sideChatFor` in `data.sideChat`.
import { z } from 'zod'
import { getRouteApi, useRouter } from '@tanstack/react-router'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { report } from '../../errors/reporter.ts'
import { useAgyModels } from '../../lib/agyModels.ts'
import { copyText } from '../../lib/copyText.ts'
import { readsLive, readsLiveServer } from '../../lib/dataSource.ts'
import { useInboxBadge, useInboxStreamHost } from '../../lib/inboxFeed.ts'
import { workspacesSources } from './loadWorkspacesState.ts'
import { useSettledState } from './useSettledState.ts'
import { workspacesHome } from './home.ts'
import { MarkdownChatsContext } from '../../blocks/markdownChats.ts'
import { MarkdownFeaturesContext } from '../../blocks/markdownFeatures.ts'
import { createDraftBook } from './blocks/draftBook.ts'
import { openMoved } from './blocks/moveToWorkspace.ts'
import { layoutsSeenOf, switchTo, withLoadedLayouts } from './blocks/workspaceLayout.ts'
import { followTab, withShownTabs } from './shownTabs.ts'
import { dropRestored, dropSend, keepSend, loadDrafts, markRestored, newSendId, saveDrafts } from './draftStorage.ts'
import { chatPanesOf, paneMoves, withMovedChats } from './paneFollow.ts'
import { WorkspacesScreen } from './screens/WorkspacesScreen.tsx'
import type { ComposerAnswer } from './blocks/useComposerActions.ts'
import type { WorkspacesData, WorkspacesUi } from './types.ts'
import type { ScreenState } from '../../lib/screenState.ts'
import { ModelRestartFailed } from './blocks/ModelRestartFailed.tsx'
import { useLiveEffort } from './useLiveEffort.ts'
import { keptOnPane, useLiveModel, withRestarting } from './useLiveModel.ts'
import { useLiveSkills } from './useLiveSkills.ts'
import { useLiveTerminal } from './useLiveTerminal.ts'
import { useLiveTranscripts } from './useLiveTranscripts.ts'
import { useLayoutWrites } from './useLayoutWrites.ts'
import { useWorkspaceEdits } from './useWorkspaceEdits.ts'
import { useLiveDialogs } from './useLiveDialogs.ts'
import { useLivePending } from './useLivePending.ts'
import { useLiveUploads } from './useLiveUploads.ts'
import { liveChatTitles, useChatLink } from './useChatLink.ts'
import { useNewChat } from './useNewChat.ts'
import { useForkedChat } from './useForkedChat.ts'
import { useSideChats } from './useSideChats.ts'
import {
  useSeenPanes,
  useWorkspacesActions,
  useWorkspacesUi,
  workspacesDraftBook,
  type WorkspacesStateKey,
} from './workspacesStore.ts'
import { navRoute } from '../../lib/navRoutes.ts'
import { useSettingsChatWidth, useSettingsRichText, useVisibleNavPages } from '../../state/settingsStore.ts'

const titleEntries = z.array(z.tuple([z.string(), z.string()]))

const route = getRouteApi('/workspaces')

/** What the page draws while its first live read runs: the home with no workspaces, as the loading layout (R58). */
const workspacesLoading: ScreenState<WorkspacesData, WorkspacesUi> = {
  ...workspacesHome,
  data: { ...workspacesHome.data, workspaces: [], panes: [] },
}

/**
 * A draft book for `state`, from the drafts saved before the last reload. Each change is saved in sessionStorage first,
 * so a keystroke that crashes the page is kept for Reload app.
 */
const draftsFor = (state: WorkspacesStateKey) =>
  createDraftBook(loadDrafts(state), (drafts) => {
    saveDrafts(state, drafts)
  })

/** The live module's send, stop or command, loaded when first used; a module that fails to load is reported. */
const viaLive = (
  use: (live: typeof import('../../lib/chatSend.ts')) => Promise<ComposerAnswer>,
): Promise<ComposerAnswer> =>
  import('../../lib/chatSend.ts').then(use, (error: unknown) => {
    report(error, 'handler')
    return false
  })

/** A reply's Copy: a refusal that is not the browser's NotAllowedError goes to `report`, without the text. */
const copyReply = (text: string) =>
  copyText(text, {
    report: (error) => {
      report(error, 'handler')
    },
  })

export function WorkspacesPage() {
  // A slow live read comes as its promise (loadWorkspacesRoute): until it settles the page draws its loading layout,
  // in this same tree, from the home with no workspaces (NCC-181).
  const settled = useSettledState(route.useLoaderData().state)
  const state = settled ?? workspacesLoading
  const navPages = useVisibleNavPages()
  const chatWidth = useSettingsChatWidth()
  // The rich text features of Settings (Rich text): each message draws only the ones that are on, and draws again
  // when one changes, with no reload.
  const richText = useSettingsRichText()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const edits = useWorkspacesUi(search.state)
  const seen = useSeenPanes(search.state)
  const { setUi, showState, send, followPanes } = useWorkspacesActions()
  const router = useRouter()
  useEffect(() => {
    showState(search.state)
  }, [showState, search.state])
  const live = readsLive({ state: search.state, source: search.source }, workspacesSources)
  // The page's stream also gives the app's Inbox badge its events, so the app holds one stream (lib/inboxFeed.ts).
  const inboxChanged = useInboxStreamHost(live)
  useEffect(() => {
    let stop: (() => void) | undefined
    let gone = false
    if (readsLiveServer() && live) {
      void import('./liveWorkspaces.ts').then((live) => {
        if (!gone) stop = live.watchLiveWorkspaces({ onChange: () => void router.invalidate(), onInbox: inboxChanged })
      })
    }
    return () => {
      gone = true
      stop?.()
    }
  }, [router, live, inboxChanged])
  // Pane follow (W5): a chat whose ID changed on its pane since the last list takes the changes of its old ID, in this
  // render already, and in the store before the browser paints.
  // Each live Claude chat's model (W10): while a restart runs, the chat's composer is off and says so.
  // A restarted chat reads its transcript again, as its stream may have ended (not-found) while the chat restarted.
  const retryTranscriptRef = useRef<(liveChat: string) => void>(() => undefined)
  const agyModels = useAgyModels(readsLiveServer() && live)
  const models = useLiveModel(readsLiveServer() && live, state.data, (liveChat) => {
    retryTranscriptRef.current(liveChat)
  })
  // A chat whose restart runs stays on its pane for pane follow, even while the list shows a shell there.
  const panes = useMemo(() => keptOnPane(chatPanesOf(state.data), models.restarting), [state.data, models.restarting])
  const moves = useMemo(() => paneMoves(seen, panes), [seen, panes])
  const changed = useMemo(() => withMovedChats(edits, moves), [edits, moves])
  useLayoutEffect(() => {
    followPanes(search.state, panes)
  }, [followPanes, search.state, panes])
  // The drafts of the shown state, one book for every visit: another `?state=` gets its own.
  const drafts = workspacesDraftBook(search.state, () => draftsFor(search.state))
  // One object per change, so the screen starts again from the merged ui only when the store changes. A loaded layout
  // newer than the owner's change, such as a herdr layout read again, replaces his (withLoadedLayouts).
  const current = state.data.current
  const ui = useMemo(() => withLoadedLayouts(state.ui, changed, current), [state.ui, changed, current])
  // The ui now, also for a change that comes after a later render: a send that ends after the owner opened another
  // chat clears its draft, and must keep the layouts and focus he sees then, not the ones of the render that sent it.
  const uiRef = useRef(ui)
  const loadedRef = useRef(state.ui.layouts)
  useLayoutEffect(() => {
    uiRef.current = ui
    loadedRef.current = state.ui.layouts
  })
  // Each change keeps the layouts and focus the owner sees now, and which loaded layouts he saw, so a newer one replaces
  // only what he changed before it came.
  const changeUi = (change: Partial<WorkspacesUi>) => {
    const now = uiRef.current
    setUi(search.state, {
      ...(now.layouts === undefined ? {} : { layouts: now.layouts, focusedPane: now.focusedPane }),
      ...change,
      layoutsSeen: layoutsSeenOf(loadedRef.current),
    })
  }
  const { data: liveData, transcripts } = useLiveTranscripts(readsLiveServer() && live, state.data)
  useLayoutEffect(() => {
    retryTranscriptRef.current = (liveChat) => {
      transcripts?.retry(liveChat)
    }
  })
  // A tab the workbench follows a moved chat to (W2d) shows in place of herdr's active tab, drawn from each layout read.
  const { data, ui: shownUi } = useMemo(() => withShownTabs(liveData, ui), [liveData, ui])
  const files = useLiveUploads(readsLiveServer() && live)
  const pendings = useLivePending(readsLiveServer() && live, search.state, drafts)
  // Each live Claude chat's terminal dialog while it needs the owner (R69).
  const dialogs = useLiveDialogs(readsLiveServer() && live)
  // Each live shell pane's terminal output & input store.
  const terminals = useLiveTerminal(readsLiveServer() && live)
  // Each live Claude chat's "/" list, read from the server each time it opens (review R34).
  const skillLists = useLiveSkills(readsLiveServer() && live)
  // Each live Claude chat's effort (W10): a set level shows until the next list read.
  const efforts = useLiveEffort(readsLiveServer() && live, state.data)
  // The Inbox badge: the app's live count on the live home, the shown state's number on fixtures (lib/inboxFeed.ts).
  const railBadge = useInboxBadge(data.railBadge, live)
  // The live side chats (backend #460): the side chat of the chat the owner opened it for, while that chat is a live
  // Claude chat; none for a Codex chat or a shell, and the fixtures keep their own.
  const sides = useSideChats(readsLiveServer() && live)
  const sidePane = data.panes.find((p) => p.id === shownUi.sideChatFor)
  const sideChat =
    sides === undefined
      ? data.sideChat
      : sidePane?.type === 'chat' && sidePane.liveChat !== undefined && sidePane.takesCommands !== undefined
        ? sides.sideChatOf(sidePane.id, sidePane.liveChat, sidePane.head.title)
        : undefined
  const screenData = withRestarting({ ...data, railBadge, sideChat }, models.isRestarting)
  const layoutWrites = useLayoutWrites(readsLiveServer() && live, data, (workspace, chat, tab) => {
    changeUi(followTab(liveData, uiRef.current, workspace, chat, tab))
  })
  // The live list's edits (R41, R42): renames, the workspaces' order and a close, shown from the next list read.
  // A chat moved to another workspace (backend #435) keeps its ID: the list read that shows it moved opens it there, as
  // a tap on its row would, and the phone's or tablet's open chat stays open. herdr puts it in a new tab of that
  // workspace, which is not its active one, so once a layout read lists that tab the workbench shows it, as it does
  // after a Move to tab (W2d, `followTab`).
  const movedRef = useRef<{ readonly chat: string; readonly workspace: string } | undefined>(undefined)
  // A fork (backend #443) is one of the edits: its new chat opens as a new chat does, once the list shows it.
  const currentUi = useCallback(() => uiRef.current, [])
  // A fork whose chat does not start in time, or whose pane the list shows as a shell, ends with a line (#443 real run).
  const forkFailRef = useRef<(line: string) => void>(() => undefined)
  const followFork = useForkedChat({
    data,
    herdrTabs: liveData.liveTabs,
    ui: currentUi,
    change: changeUi,
    // A fresh server read through the open watcher, not the cache the events keep (liveWorkspaces.ts); with no
    // watcher the route's load reads the server.
    readList: () => {
      void import('./liveWorkspaces.ts').then((m) => {
        m.readListAgain()
        void router.invalidate()
      })
    },
    fail: (line) => {
      forkFailRef.current(line)
    },
  })
  const workspaceEdits = useWorkspaceEdits(
    readsLiveServer() && live,
    data,
    (chat, next) => {
      const owner = next.workspaces.find((w) => w.chats?.some((c) => c.id === chat))?.id
      movedRef.current = owner === undefined ? undefined : { chat, workspace: owner }
      changeUi(openMoved(next, uiRef.current, chat))
    },
    followFork,
    // A new workspace (W4) opens once the list shows it, as a click on its tab does: the desktop shows it, and the
    // phone's and the tablet's list shows it with the others.
    (workspace, next) => {
      changeUi(switchTo(next, uiRef.current, workspace))
    },
  )
  useLayoutEffect(() => {
    forkFailRef.current = (line) => {
      workspaceEdits?.show(line)
    }
  })
  useEffect(() => {
    const moved = movedRef.current
    const tab =
      moved === undefined ? undefined : liveData.liveTabs?.[moved.workspace]?.find((t) => t.chats.includes(moved.chat))
    if (moved === undefined || tab === undefined) return
    movedRef.current = undefined
    if (!tab.active && tab.id !== undefined)
      changeUi(followTab(liveData, uiRef.current, moved.workspace, moved.chat, tab.id))
  })
  // The file chips of a chat that left for a new ID on its pane go, as its draft stays behind: the server holds each
  // upload for the chat that started it, so the new chat's send could not name them.
  // Its pending send goes as its pane stops reading its transcript (livePending.ts).
  useEffect(() => {
    for (const old of moves.keys()) files.drop(old)
  }, [moves, files])
  // A tap on a push notification links to one chat (`?chat=`, d-118): it opens as a tap on its row would.
  const clearChatLink = useCallback(() => {
    void navigate({ search: (prev) => ({ ...prev, chat: undefined }), replace: true })
  }, [navigate])
  // A chat made since the page last read the list is not in the list it comes back with: the link reads it again.
  const readAgain = useCallback(
    async (chat: string) => {
      if (!(readsLiveServer() && live)) return false
      const listed = await import('./liveWorkspaces.ts').then((l) => l.serverListsChat(chat))
      if (listed) void router.invalidate()
      return listed
    },
    [router, live],
  )
  // A `?chat=` link waits for the first state: the loading layout's home lists no chat (NCC-181 review).
  useChatLink(settled === undefined ? undefined : search.chat, data, currentUi, changeUi, clearChatLink, readAgain)
  // The sends and stops in flight, by chat: a pane keeps its own guard only while it shows, so a chat opened again while
  // its send or stop is pending must not post a second one. `once` answers `false` (nothing sent) meanwhile. A send and a
  // clear of the chat's terminal input go one after the other: no send starts while a clear is pending, as the clear
  // sends the draft itself once it answers, and a clear waits for a send that is pending, so its resend is not refused.
  const pendingRef = useRef(new Map<string, Promise<ComposerAnswer>>())
  const once = (key: string, run: () => Promise<ComposerAnswer>): Promise<ComposerAnswer> => {
    const pending = pendingRef.current
    if (pending.has(key)) return Promise.resolve(false)
    let started: Promise<ComposerAnswer>
    try {
      started = run()
    } catch (error) {
      // A throw before the request must not leave the box empty with nothing sent (NCC-213): `false` puts the text
      // back and turns Send on again.
      report(error, 'handler')
      return Promise.resolve(false)
    }
    const running = started.finally(() => {
      pending.delete(key)
    })
    pending.set(key, running)
    return running
  }
  // The server ID of a live chat with a transcript stream (`claude` or `agy`): none for a sample chat or Codex.
  const liveChatOf = (chat: string) => {
    if (!readsLiveServer() || !live) return undefined
    const pane = data.panes.find((p) => p.id === chat)
    return pane?.type === 'chat' ? pane.liveChat : undefined
  }
  // The server ID of a live Claude chat (`takesCommands` set): used for Claude-only dialogs and commands.
  const claudeChatOf = (chat: string) => {
    if (!readsLiveServer() || !live) return undefined
    const pane = data.panes.find((p) => p.id === chat)
    return pane?.type === 'chat' && pane.takesCommands !== undefined ? pane.liveChat : undefined
  }
  // The server ID of a live shell pane (`liveTerminal` set).
  const liveTerminalOf = (chat: string) => {
    if (!readsLiveServer() || !live) return undefined
    const pane = data.panes.find((p) => p.id === chat)
    return pane?.type === 'shell' ? pane.liveTerminal : undefined
  }
  const onSend = (chat: string, text: string): Promise<ComposerAnswer> =>
    pendingRef.current.has(`clear:${chat}`)
      ? Promise.resolve(false)
      : once(`send:${chat}`, () => {
          const liveChat = liveChatOf(chat)
          if (liveChat !== undefined) {
            const attached = files.readyOf(chat)
            const names = files.sending(attached)
            let sendId = ''
            const settled = () => {
              dropSend(search.state, sendId)
            }
            let bubble: ReturnType<typeof pendings.start>
            try {
              // A new ID for each send: the server refuses one it has seen (409 duplicateSend).
              sendId = newSendId()
              // A send whose request got no answer before is settled by this one: the owner acted on its text.
              dropRestored(search.state, chat)
              keepSend(search.state, { chat, liveChat, sendId, text, files: [...names], at: Date.now() })
              bubble = pendings.start(liveChat, text, names, settled)
            } catch (error) {
              // A throw before the request gives the files back with the text (`once` answers `false`, NCC-213).
              files.settled(attached, false)
              throw error
            }
            const posted = viaLive((m) => m.sendPrompt(liveChat, text, attached, sendId, report))
            // An answer settles the kept send: a miss puts the text back in the draft, which is saved. With no answer
            // the server may have it, and a reload ends the request so in the second before the page goes: the text
            // goes back in the draft, and the kept send stays, marked, for the next load to read (keptSends.ts).
            void posted.then(
              (answer) => {
                if (typeof answer === 'object' && answer.noAnswer === true) markRestored(search.state, sendId)
                else settled()
                if (answer === true) bubble?.sent()
                else bubble?.missed()
              },
              () => {
                settled()
                bubble?.missed()
              },
            )
            // A file removed while the send is pending is deleted only when the send did not go through.
            void posted.then(
              (answer) => {
                files.settled(attached, answer === true)
              },
              () => {
                files.settled(attached, false)
              },
            )
            return posted.then((answer) => {
              if (answer === true) files.sent(chat, attached)
              else if (typeof answer === 'object' && answer.uploadConflict === true) files.conflict(chat, attached)
              // A clear of the terminal input is one at a time for the chat, as its send is, in any pane that shows it.
              if (typeof answer !== 'object' || answer.clearInput === undefined) return answer
              const clearInput = answer.clearInput
              const sending = () => pendingRef.current.get(`send:${chat}`) ?? Promise.resolve(false)
              return {
                ...answer,
                clearInput: () => once(`clear:${chat}`, () => sending().then(clearInput, clearInput)),
              }
            })
          }
          return send(chat, text).then(
            () => true,
            (error: unknown) => {
              report(error, 'handler')
              return false
            },
          )
        })
  // New chat (W3): Start chat starts a live Claude chat and opens it when the list shows it (useNewChat.ts).
  const newChat = useNewChat(readsLiveServer() && live, {
    data,
    herdrTabs: liveData.liveTabs,
    open: ui.newChatOpen === true,
    ui: currentUi,
    change: changeUi,
    send: onSend,
    drafts,
    readList: () => void router.invalidate(),
  })
  // The chats a message can mention, keyed by their titles' text, so a read that changes no title draws nothing again.
  const titlesKey = JSON.stringify([...liveChatTitles(data)])
  const mentionChats = useMemo(
    () => ({
      chats: new Map(titleEntries.parse(JSON.parse(titlesKey))),
      open: (chat: string) => void router.navigate({ to: '/workspaces', search: { chat } }),
    }),
    [titlesKey, router],
  )
  return (
    <MarkdownFeaturesContext value={richText}>
      <MarkdownChatsContext value={mentionChats}>
        <WorkspacesScreen
          // The app always shows the Settings gear and the drawer's Settings row (d-119); a Figma state's story does not.
          settingsEntry
          loading={settled === undefined}
          navPages={navPages}
          data={screenData}
          ui={shownUi}
          viewport="desktop"
          drafts={drafts}
          layoutWrites={layoutWrites}
          edits={workspaceEdits}
          onUiChange={changeUi}
          onRetry={() => void router.invalidate()}
          transcripts={transcripts}
          terminalOf={(chat) => terminals(liveTerminalOf(chat))}
          chatWidth={chatWidth}
          skillLists={skillLists}
          onCopy={copyReply}
          onSend={onSend}
          newChat={newChat}
          onSideAsk={
            sides === undefined
              ? undefined
              : (chat, question) => {
                  const pane = data.panes.find((p) => p.id === chat)
                  return pane?.type === 'chat' && pane.liveChat !== undefined && pane.takesCommands !== undefined
                    ? sides.ask(pane.liveChat, question)
                    : Promise.resolve(false)
                }
          }
          onSideStop={
            sides === undefined
              ? undefined
              : (chat) => {
                  const pane = data.panes.find((p) => p.id === chat)
                  return pane?.type === 'chat' && pane.liveChat !== undefined
                    ? sides.stop(pane.liveChat)
                    : Promise.resolve(false)
                }
          }
          filesOf={(chat) => files.filesOf(chat, liveChatOf(chat))}
          pendingOf={(chat) => pendings.pendingOf(liveChatOf(chat))}
          dialogOf={(chat) => dialogs(liveChatOf(chat))}
          effortOf={(chat) => {
            const pane = data.panes.find((p) => p.id === chat)
            const head = pane?.type === 'chat' ? pane.head : undefined
            if (head?.kind === 'agy') {
              const liveId = liveChatOf(chat)
              const model = models.ofAgy(chat, liveId, head.agyModel, agyModels)
              return model === undefined ? undefined : { level: undefined, model }
            }
            const effort = efforts.of(chat, claudeChatOf(chat), head?.effortLevel)
            return effort === undefined
              ? undefined
              : { ...effort, model: models.of(chat, claudeChatOf(chat), head?.modelId) }
          }}
          onStop={(chat) => {
            const liveChat = liveChatOf(chat)
            return liveChat === undefined
              ? Promise.resolve(false)
              : once(`stop:${chat}`, () => viaLive((m) => m.stopChat(liveChat, report)))
          }}
          onCommand={(chat, request) => {
            const liveChat = claudeChatOf(chat)
            return liveChat === undefined
              ? Promise.resolve(false)
              : once(`command:${chat}`, () =>
                  viaLive((m) => m.sendCommand(liveChat, request, report)).then((answer) => {
                    // The server sends no event when the cleared chat gets its new ID: read the list until it shows.
                    if (answer === true && request.command === 'clear')
                      void import('./liveWorkspaces.ts').then((m) => m.readAfterClear(liveChat))
                    return answer
                  }),
                )
          }}
          onNavigate={(page) => {
            // The desktop rail's More goes to Toolkit (d-105); the tablet's and the phone's open the drawer (d-119).
            // Only the pages that have a route go somewhere; the others wait for theirs.
            const to = page === 'more' ? '/toolkit' : navRoute(page)
            if (to !== undefined) void navigate({ to })
          }}
        />
        <ModelRestartFailed
          session={models.failed}
          onClose={models.dismissFailed}
          onCopy={(text) => copyReply(text).then((copied) => copied.ok)}
        />
      </MarkdownChatsContext>
    </MarkdownFeaturesContext>
  )
}
