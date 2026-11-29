# Workspaces page

The Workbench of Figma page 89:2: frames D (desktop), T (tablet) and M
(phone). The saved frames are in `references/workspaces/`; run
`pnpm fidelity workspaces <frameId>` from the repo root to compare one.

Test paths without a folder are in this folder; `app/` and `lib/` are
under `web/src/`. The route tests' fake server is
`lib/fakeWorkspacesServer.ts` unless a rule names another. Each feature's
user-facing lines are in its test.

- A part the library cannot draw goes in `LIBRARY_GAPS.md` with the part
  used now; never hand-build it in a block.
- `?chat=<chat ID>` opens that live chat as a row tap would, then leaves
  the URL (`useChatLink.ts`); push notifications link there (d-118). A
  chat the live data does not list opens nothing.

## Every live write

- Requests go through the typed RPC client with each ID URL-encoded once,
  and each body is the contract's request schema.
- report() gets only a 5xx or an answer the page does not expect, with the
  action or step, kind and status. Never put user text in a report or a
  log: no prompt, instruction, name, file name, question, answer, dialog
  text, label, session or chat ID unless a rule below allows it.
- A new name or order shows only from the list read, never before, so a
  miss leaves the old one. The list edits (rename, order, close, create,
  move, fork) run one at a time.
- A miss shows one line by kind (with Dismiss for list edits). Retry
  shows only where a rule below names it.

## Live data

- In development the home reads live (d-117) with no `?state=` and no
  `?source=`, and with `?source=live`; `?source=fixtures` and `?state=`
  show sample data. `liveWorkspaces.ts` maps the workspaces, a pane per
  chat. A shell's terminal and a Codex transcript are not live
  (`blocks/NotLive.tsx`); a live Codex composer is disabled
  (`composer.notLive`).
- An expected miss shows no workspaces, never the sample ones, and
  `blocks/LiveNotice.tsx` with Retry in every layout; any other error goes
  to RouteError (`app/WorkspacesLiveDefault.test.tsx`).
- The live page offers only what a route backs (R41, R42): New chat, Fork
  and Side chat (Claude only), Move to workspace, Rename chat (not in a
  desktop pane's menu), Close pane…, Compact context…, Clear context… and
  the desktop layout actions. Subtask stays hidden. Fixture states keep
  every action and edit control (`app/WorkspacesLiveUnbacked.test.tsx`).
- Panes are herdr's active tab: `GET /api/workspaces/:workspace/layout` on
  load, on `workspaces.changed` and on that workspace's `layout.changed`;
  `liveLayout.ts` maps the tree by the rule in its header. A layout miss
  keeps the first four chats with a status bar line until every layout
  reads, reported once per outage (d-115, `app/WorkspacesLiveLayout.test.tsx`).
- Background trips (`lib/pageResume.ts`): a request with no answer at all
  while hidden, after it hid mid-request, or within 5 s of showing again
  is iOS closing it: no line, no report, one per trip (none if one came
  while hidden), retried once the page shows. Hidden, the page does not
  reconnect (R70). A server answer, a 5xx too, is never quiet. The list
  read takes the same rule (`app/WorkspacesLiveListResume.test.tsx`,
  `lib/pageResume.test.ts`).
- Reconnect backoff (R70, `lib/reconnectBackoff.ts`): full jitter below
  0.5, 1, 2, 4, 8, 16 s, then 30 s at most; SSE `retry` is ignored. It
  covers a stream end or drop, no answer in 8 s and a 5xx. Misses show
  "Reconnecting…" and report nothing until 4 in a row while shown and
  10 s since the first (R43); at 10 s it tries at once, then shows and
  reports once. An answering read, the page back at the front and
  `online` restart the steps. An `error` event, an unreadable event, a
  refusal and a 4xx show at once.
- `/api/events` (`watchLiveWorkspaces`) takes the same backoff and
  4-and-10-s rule for its status bar line, with no report. A list read
  with no answer (no status, timeout, 5xx with no error body) after a
  list showed keeps it and its cached layouts for that window; a 4xx or an
  error body shows the notice at once (R43b, `liveWorkspaces.test.ts`,
  `app/WorkspacesQuietReconnect.test.tsx`).
- A stream with no byte for 45 s, pings too, is lost: `lib/eventFrames.ts`
  closes it and the page reconnects.

## List edits

`useWorkspaceEdits.ts`, `liveWorkspaceEdits.ts` (R41, R42).

- Phone and tablet Edit draws only what a route backs: per workspace a
  handle (`blocks/ReorderHandle.tsx`, `blocks/useWorkspaceReorder.ts`),
  Rename, and × when it has a chat; chats get no edit controls. A drag or
  arrow key on a handle posts the whole new order to `POST
  /api/workspaces/order`, held until the next list read; during a drag
  groups show headers only, an edge scrolls the list, and only the
  starting pointer moves it. 409 orderStale and a 404 read the list again
  (`app/WorkspacesLiveEdits.test.tsx`).
- Rename (workspace or chat; a chat's is herdr's pane label): trimmed;
  empty or unchanged is not sent, nor one `Label` refuses (over 64
  characters, a control character). A 400 shows the server's message.
- Close (`blocks/CloseWorkspaceDialog.tsx`) names the workspace and each
  chat that ends, then posts `{ confirm, panes }`, never herdr's group
  close; the workspace leaves only with the list read after the 204. 409
  `workspace-not-ready` shows a line by state (`working`, `needsYou`,
  `holdsServer`, `group`; no force); `panesChanged` reopens the dialog
  with the new list; a 400 or 404 reads the list
  (`app/WorkspacesLiveClose.test.tsx`).
- New workspace (R59, `blocks/NewWorkspaceDialog.tsx`), from the phone's
  and tablet's + menu (M15) and the desktop sidebar's + (D2 105:617), is
  one library `Dialog` with an optional name, sent trimmed or absent (the
  server names it "untitled"); a `Label` refusal is the field error. A 201
  opens the workspace (`switchTo`) with the first list read that shows it
  (after `workspaces.changed` or the page's own read 2.5 s later). A 400
  shows the server's words; herdr's 502, 503, a bare 5xx and no server get
  Retry with the same name; no answer in 30 s gets no Retry. The fixtures
  keep M15's in-list field (`app/WorkspacesLiveCreate.test.tsx`).
- Move to workspace (`blocks/moveToWorkspace.ts`) lists the other
  workspaces only (none means no action). A chat that is its workspace's
  last asks first (`blocks/MoveWorkspaceDialog.tsx`), as the move closes
  it. A 200 keeps the chat ID: the first list read that shows it opens it
  in its new workspace (`openMoved`), the workbench follows its new tab
  (`followTab`), and an emptied workspace (`sourceClosed`) leaves. 409
  states `sameWorkspace`, `working`, `needsYou`, `holdsServer` have lines;
  a 404 reads the list (`app/WorkspacesLiveMove.test.tsx`).

## Fork, new chat, side chat

- Fork (`forkChat`, `useForkedChat.ts`) posts at once with a new create ID
  only; the server names and places the copy. Figma's Fork form (D15, T8,
  M18) stays the fixtures'. No Fork for Codex or a shell
  (`blocks/chatCommands.ts` `withCommands`). The chat opens as a new chat
  does (`openListedChat.ts`) once listed ready or needing the owner;
  `starting` waits for `workspaces.changed`. A pane listed as a shell
  reads again after 2.5 s and a second shell read ends the wait; no chat
  by 75 s ends it. The source chat goes on. 409 `noSession`, `nameTaken`,
  `folderNotAllowed` and a 404 have lines (`app/WorkspacesLiveFork.test.tsx`).
- New chat (`useNewChat.ts`, `lib/startChat.ts`, `liveNewChatForm.ts`,
  `blocks/newChatStart.ts`) is Figma's form (D3, T7, M7) cut to what the
  server can start (references D03 and M07 `deviations.md`): for a new tab
  from + (M15), a workspace's ⋯ (M14) or the desktop tab + (D1); beside a
  chat (`ui.newChatBeside`, `row`) from its actions or pane menu (D2b).
  Start posts `POST /api/chats` with a new create ID (`newSendId`); Retry
  resends the same start. Once listed ready or needing the owner it opens
  as a row tap does, with no herdr focus change; a ready chat gets the
  first message through the composer's send (new send ID), a needs-you one
  gets it in its box. `starting` and `duplicateCreate` (matched by a pane
  new since the start, and the name) wait for `workspaces.changed`; no
  read loop. Cancel ends the wait (`app/WorkspacesNewChat.test.tsx`).
- Side chat (`liveSide.ts`, `useSideChats.ts`, `ui.sideChatFor`): the
  phone and tablet sheet (M5, T2), the desktop panel (D2) or inside the
  workbench pane (D5), drawn from questions kept in page memory by server
  chat ID. Send posts the question only, nothing earlier. The page polls
  `GET /api/chats/:chat/side/:side` every 500 ms to a last state and never
  holds its event stream (that takes the browser's last HTTP/1.1
  connection). Missed reads retry up to 150 s; a 404 means the server
  restarted; none by 150 s is reported. One question per chat at a time;
  over `maxSideQuestion` is not sent; a miss puts the question back. While
  `waiting`, Stop posts `.../stop` and keeps the text so far; a missed
  stop is quiet. An ask's miss shows one line by kind, with Retry for
  `sideBusy`, a 5xx, a 429 or no answer. The chat never sees the question
  or answer. report() gets only an ask's 5xx and, once per answer, a read's error, a lost or
  unexpected answer, never a chat ID. No paperclip or own-pane action.
  The draft is keyed `side:<pane>`. The sheet docks on the keyboard while
  its box has focus and closes only on ×, a grabber swipe, Escape and
  (phone) a scrim tap (R71, `app/WorkspacesSideChatDock.test.tsx`). No
  side chat for Codex or a shell (`app/WorkspacesLiveSide.test.tsx`, fake
  `lib/fakeSideServer.ts`).

## Transcript

- `liveTranscript.ts` opens the transcript stream, then reads, and
  applies each `transcript.changed` by entry ID, only while the pane
  shows (`TranscriptWatch`, `useLiveTranscripts.ts`). A stream route 404
  gives one read, quietly. An `error` of kind `not-found` (the chat left
  the list) ends quietly with no reconnect; only the kind decides, never
  the message. Any other miss shows a line with Retry
  (`blocks/TranscriptProblem.tsx`) and reports once per outage with kind,
  status and chat ID only, never text, a tool target or the server's
  message (`liveTranscript.test.ts`, `app/WorkspacesLiveTranscript.test.tsx`,
  fake `lib/fakeTranscriptServer.ts`).
- Paging: the newest 100 entries, then 100 more per read when the earlier
  line is in view, one read at a time, up to the 500 cap, keeping the
  reader's place (`earlierSlot`). A page goes in only when scrolling rests
  150 ms (`usePinnedEnd` `idle`); a resting finger holds it until 150 ms
  after lift, at most 3 s (`blocks/PinnedEndIdle.test.tsx`). A miss shows
  "Earlier entries not loaded — <kind>" with Retry. A read again
  takes as many entries as the view holds; a 409 reads the newest page
  (`WorkspacesEntryRenders.test.tsx`).
- `UserEntry.files` draw a chip per name (`blocks/SentFileChip.tsx`,
  `app/WorkspacesEntryFiles.test.tsx`). `ErrorEntry` is an "Error"
  `event` entry. A `NoteEntry` (R46) is a muted `note` line with its
  kind's icon, never the owner's bubble (`blocks/NoteLine.tsx`).
- A `peer` note (R55) is the library's `Message from="peer"`; the sender
  is `message.from`, "another chat" when null, or the name in its label
  (`app/WorkspacesNoteLines.test.tsx`). `relayedNoticeOf` lifts the
  harness's relayed-content notice into a disclosure only when the exact
  `relayedNotice` text is the last paragraph (a subagent report: the first
  line). It is a safety notice: never dropped; a reworded or mid-text one
  stays text (`blocks/PeerEntry.tsx`).
- Stop-hook rewrites (R62, `rewrittenReplies.ts`): a draft whose
  `replacedBy` reply is present folds under that reply's "Reply rewritten"
  toggle, oldest first; the last reply carries every draft. Entries are
  keyed by ID, so the fold mounts no other entry
  (`rewrittenReplies.test.ts`, `app/WorkspacesRewrittenReply.test.tsx`).
- A tool call with a `kind` (R32) draws icon, `title` and `label`; the raw
  name is only the icon's title (`blocks/ToolRow.tsx`). Two or more in a
  row are one summary row (`blocks/toolGroups.ts`, `blocks/ToolGroup.tsx`)
  whose open state is its own, keyed by its first call's ID; a working
  chat's newest run stays open until an entry follows. A call with no kind
  draws as Figma's tool line, never grouped
  (`app/WorkspacesToolRows.test.tsx`). Tool and event lines stay one line
  (d-131); a cut one is a button that shows the full text
  (`blocks/CutToolLine.tsx`, NCC-147, `app/WorkspacesCutLineTap.test.tsx`).
- Markdown (`blocks/EntryText.tsx` via `../../blocks/MarkdownText.tsx`):
  GFM (R51); HTML stays text; only http, https and mailto links are
  links, in a new tab (R56, `app/WorkspacesMarkdownLinks.test.tsx`). Only
  an image of a brain file loads, through `/api/files/raw`
  (`../../blocks/MarkdownImage.tsx`); any other image shows its alt text
  and loads nothing, and the zoom button is never inside a link
  (`WorkspacesImage.test.tsx`). GitHub alerts are `Callout`s
  (`WorkspacesCallout.test.tsx`). Mermaid loads on first use, draws with
  securityLevel strict and shows only as an `<img>` of a blob: URL, so no
  script runs and nothing loads; a source that may name a node image does
  not draw (`mayLoadImage`, `WorkspacesMermaid.test.tsx`). KaTeX and its
  assets load only for text with a `$`, `trust` is off, and an unpaired
  `$` (Pandoc's rules) is escaped first (`mathPlugins.ts`,
  `WorkspacesMath.test.tsx`). Code fences use `MarkdownCodeBlock`
  (`../../blocks/MarkdownCodeFence.tsx`, fold after 20 lines); Copy goes
  through `onCopy` with no code in a report
  (`app/WorkspacesMarkdownCode.test.tsx`).

## Scroll

`blocks/usePinnedEnd.ts`.

- A live chat opens at its newest entry and follows it unless the reader
  scrolled up; back at the end it follows again
  (`app/WorkspacesTranscriptScroll.test.tsx`).
- Only the reader leaves the end: a moving finger, a wheel, a scroll key,
  a mouse drag or focus moved into an entry; focus on the transcript body
  is not the reader's (R61, `app/WorkspacesSendStaysEnd.test.tsx`). A
  reader's scroll that lands before its event still leaves the end. Reader
  input counts for 500 ms, or 3 rendering steps when frames run slow.
- Another scroll away from the end goes back in the same frame only within
  1.5 s of a layout change the page made (resize, keyboard, entry change,
  page back on screen; R33); later it is the reader's
  (`app/WorkspacesTranscriptQuietScroll.test.tsx`).
- Away from the end, a change above the view keeps the first visible entry
  in place (Safari has no scroll anchoring).
- Hiding and showing the desktop sidebar remounts the pane; the new pane
  takes the old watch and place (`lib/remountGrace.ts`, `remountWatch.ts`),
  so it reads nothing (`app/WorkspacesSidebarToggle.test.tsx`, NCC-175).
  Fixture chats keep their scroll, so fidelity frames do not move.
- More than a screen above the end, a newest-message button sticks 8 above
  the transcript's bottom (`blocks/NewestButton.tsx`). Its press is
  cancelled at its start, so focus and the keyboard stay; its state is a
  store only it reads, so a scroll renders no entry
  (`app/WorkspacesScrollNewest.test.tsx`).

## Send, stop and the input box

- `lib/chatSend.ts` sends to the chat whose composer sent it, read at send
  time. The box empties as the send starts and a pending bubble shows
  (`livePending.ts`, `blocks/PendingEntry.tsx`); it is not an entry
  (`ChatPending`), and it leaves in the render that draws the matching
  `user` entry (same trimmed text and `sentFileName`), so text never shows
  twice; else at a transcript read from 10 s after the 204. A miss puts the
  text back before newer text (`DraftBook.restore`)
  (`app/WorkspacesPendingSend.test.tsx`).
- Each Send, a Retry and the send after a clear carries a new `sendId`
  (the server refuses an ID it has seen with 409 duplicateSend). Until
  answered, it is kept in
  sessionStorage (`draftStorage.ts`; never a file's bytes). On load
  `keptSends.ts` reads its result: `pending` again 1.5 s later, at most 5
  times; `sent` forgets it; `notSent`, `notSubmitted`, `unknown`, a 404, 5
  pendings or an age over 10 min (no read) put the text back with a line.
  A send whose request got no answer is marked `restored`; a later `sent`
  withdraws the text (`DraftBook.withdraw`). A restored send whose text
  the owner changed or cleared, or whose chat sends again, is forgotten. The page never resends by itself, and the read reports
  nothing (`app/WorkspacesSendReload.test.tsx`).
- Stop shows only while the chat works. One send and one stop in flight;
  text over `maxPromptChars` is not sent; a miss puts the text back and
  shows one line by kind, with Retry for a 5xx, no answer or a 429; a Stop
  on a chat that does not work is quiet
  (`blocks/useComposerActions.ts`, `app/WorkspacesLiveSend.test.tsx`).
  A throw in the page's send before its request reports the error and
  answers `false`, so the text goes back and Send works again (NCC-213,
  `app/WorkspacesSendKeepsFocus.test.tsx`).
- 409 `inputNotEmpty` keeps the draft, no Retry, no report, and offers
  "Clear the terminal input" (R28): a confirm (`blocks/ClearInputDialog.tsx`),
  then `POST /api/chats/:chat/input/clear` to the chat bound at send time,
  one per chat; a 204 resends the draft, and a miss keeps the draft with a
  line, with Retry (no second question) for a 5xx or no answer
  (`app/WorkspacesClearInput.test.tsx`).
  409 `notSubmitted` has Retry, no report. 409 `inputUnreadable` (send,
  command or clear) sent nothing: no Retry, no clear offer, no report;
  draft and chips stay (`app/WorkspacesInputUnreadable.test.tsx`).
- Terminal dialog (R69, R72, `blocks/DialogCard.tsx`): a needs-you Claude
  chat's dialog shows after the entries as an `OptionList variant="card"`
  of rows 44 high or more, a tap picks and Send answer sends. The pane
  reads `GET /api/chats/:chat/dialog` only while the chat needs the owner,
  its transcript loaded and no AskUserQuestion runs
  (`blocks/chatDialog.ts`): at once, every 3 s while shown, one read at a
  time (`liveDialogs.ts`), parsed with the contract; a refused reply is
  `bad-reply` and draws no new card. An answer posts `{ id, n }` once with
  `n` as given; 409 `dialogChanged` waits for the next read, another 409
  state has no Retry, and any other miss has Retry for no answer, a 5xx or
  a 429. A dialog with
  no sure options is read-only (`app/WorkspacesTerminalDialog.test.tsx`).

## Attachments

`liveUploads.ts`, `useLiveUploads.ts`; fake `lib/fakeUploadServer.ts`.

- The paperclip opens a file input with no `accept` and no `capture`;
  drop and paste add files. While the composer docks on the keyboard, the
  first touch only closes the keyboard (R29, `blocks/useKeyboardFirst.ts`,
  `app/WorkspacesAttachKeyboard.test.tsx`).
- Chunks go in order by XMLHttpRequest (60 s each; a network miss, a 5xx
  but 507, a 408 or a 429 retries twice), at most two files at once. Retry
  resumes the failed chunk, or restarts after a 409 or 404. Over 1 GiB
  fails with no request; files past 10 are not added. Remove aborts and
  sends DELETE. Send is off while a file uploads or failed; a send names
  ready uploads in chip order and may have no text. Chips belong to their
  chat (`app/WorkspacesAttachments.test.tsx`).
- A live Codex chat and a shell have no paperclip.
- An upload change renders only its chat's composers (`ChatFiles`),
  progress at most once per animation frame
  (`app/WorkspacesUploadRenders.test.tsx`).

## Composer

- Phone and tablet composers collapse to one row (R31) while unfocused
  with no text and no files, a working chat too, with Stop beside Send (M3:
  Stop 105:2838, Send 105:2844), so a turn changes no height (R45,
  `app/WorkspacesComposerOneRow.test.tsx`). A draft, a file or a disabled
  box keep it expanded; the desktop never collapses. A focus change
  renders only the composer, and the height change only resizes the
  scroller (`app/WorkspacesComposerCollapsed.test.tsx`,
  `app/WorkspacesComposerCollapsedScroll.test.tsx`).
- Chat width (`settingsStore` `chatWidth`): Wide and Narrow centre one
  `shell.threadWide` or `shell.thread` column in a desktop pane, the
  desktop's single chat and the tablet's chat; Full, the default, keeps the Figma frames; the phone, the
  sheet and side chats keep their width (`app/ChatWidthRoute.test.tsx`).
- A stacked pane is never lower than its header and composer
  (`blocks/paneFloors.ts`, measured, as no token gives that height).

## Model, effort and commands

- The pane header shows a live chat's model read-only (d-101,
  `PaneHead.effort`).
- The chat header's model chip (`blocks/EffortPicker.tsx`, `liveEffort.ts`,
  `liveModel.ts`) offers the families (Fable, Opus, Sonnet, Haiku; no
  Default) and "low" to "xhigh" effort; `max` shows but is not offered.
  Never send `/effort` or `/model` as a prompt: each writes the owner's
  Claude Code settings. Every row is off while the chat works. No picker
  for Codex (`app/WorkspacesEffort.test.tsx`, `app/WorkspacesModel.test.tsx`;
  references D02 and M03 `deviations.md`).
  - Effort posts `POST /api/chats/:chat/effort`, session only; the chip
    shows the set level until the next list read.
  - Model asks first (`blocks/ModelConfirm.tsx`); only Restart posts
    `{ model, confirm }` with the same chat ID. Chat ID, view, draft and
    kept sends stay. While it runs the composer and menu are off (the
    server answers 409 `restarting`); `starting` waits until a list read
    after `workspaces.changed` shows the chat idle, done or needing the
    owner (no read loop), or ends at once when a list read during the
    request lists the new family and that status. An answered restart rereads the
    transcript, and the chat stays on its pane until listed again
    (`keptOnPane`). A 502 `failed` shows `claude --resume <session>` with
    Copy (`blocks/ModelRestartFailed.tsx`) and retries nothing; `sameModel`
    does nothing.
- Compact context… and Clear context… (`blocks/chatCommands.ts`) are on
  only while a Claude chat is idle or done. Each opens
  `blocks/ChatCommandDialog.tsx`: /compact with an optional one-line
  instruction, /clear a confirm; a miss keeps the dialog; `inputNotEmpty`
  offers the input clear, then posts again (`blocks/useCommandRun.ts`,
  `app/WorkspacesLiveCommands.test.tsx`).
- The "/" list (R34, `liveSkills.ts`, `blocks/skillLists.ts`) reads
  `GET /api/chats/:chat/skills` on each open for the chat shown, with that
  chat's last list meanwhile; a late read or another chat's changes
  nothing. It starts with /compact and /clear; /model and /effort never
  show. A pick inserts "/<name> ". Filter (case aside): name prefix, then
  name, then description, in server order. Any miss lists the commands
  alone, never the sample; report() only for a 5xx or a contract refusal,
  kind only (`app/WorkspacesLiveSkills.test.tsx`).

## Layout writes

`blocks/layoutActions.ts`, `useLayoutWrites.ts`, `liveLayoutWrites.ts`.
Only a chat in a herdr tab the page read (`data.liveTabs`) has them; the
phone and tablet have no split, ratio or move to tab.

- Focus, zoom, swap and close. The desktop workbench's pane menu adds
  Zoom pane or Unzoom pane and Swap with… (the other chats of the pane's
  tab), both hidden for a tab's only pane; while herdr zooms only the focused pane draws (`shownView`).
  Close pane… confirms and sends the chat's ID as `confirm`
  (`blocks/CloseChatDialog.tsx`).
- A focus moves the owner's real terminal focus, so it goes only for a tap
  on a desktop pane's or chat's header (`blocks/headerTap.ts`), the menu's
  Focus in terminal or a Send there; never for a click in the transcript
  or composer, a scroll, a selection, anything on the phone or tablet, or
  the chat herdr already focuses.
- No layout moves before `layout.changed` brings it: a write stays pending
  until the next layout read changes that workspace's tabs, or 2.5 s, then
  the page reads the layout. 409 singlePane, otherTab and sameTab read the
  layout quietly; a 404 reads the list (`app/WorkspacesLayoutWrites.test.tsx`;
  another workspace's change renders no entry,
  `app/WorkspacesLayoutRenders.test.tsx`).
- Split right (`row`) and down (`column`) are off while zoomed; the new
  shell pane is not focused. A handle drag (`blocks/useRatioDrag.ts`)
  sends one ratio at pointer up, or 400 ms after the last key or
  double-click; `blocks/splitRatio.ts` clamps it to 0.1 to 0.9, and a
  handle with no herdr split returns to the server's sizes. A split's or
  ratio's 404 reads the layout again quietly
  (`app/WorkspacesLayoutSplit.test.tsx`).
- Move to tab… (`blocks/MoveChatDialog.tsx`) lists the workspace's other
  tabs, a zoomed one off (409 zoomedTab), and posts `{ tab, direction,
  beside? }` (`app/WorkspacesLayoutMove.test.tsx`).
- Shown tab (`shownTabs.ts`): after moving the focused chat, the workbench
  shows its new tab as `active` (herdr's own flag stays in `herdrActive`,
  which a focus reads) until herdr's active tab changes or the shown tab
  closes. A row tap and `?chat=` do the same (R74, `openChat`), with no
  focus sent to herdr; on the phone and tablet `openChat` selects the
  chat's workspace first (`app/WorkspacesNewChat.test.tsx`).
- Pane follow (`paneFollow.ts`): after a /clear the chat has a new ID on
  the same pane; the store moves the owner's ui to it before drawing. The
  draft does not move, and the old chat's uploads are aborted and deleted
  (`dropFiles`). After a page-sent /clear the page reads the list until
  the old ID leaves (`readAfterClear`); closing the watcher ends the reads
  and any other error throws (`liveWorkspaces.test.ts`).

## Rules

- Each transcript and terminal renders in a `BlockBoundary` keyed by its
  chat or pane id (`TranscriptBoundary.test.tsx`).
- Drafts and unanswered live sends live in sessionStorage by chat id
  (`draftStorage.ts`), never localStorage
  (`app/WorkspacesRouteRecovery.test.tsx`).
- `workspacesStore.ts` keeps the owner's `ui` changes for a page visit and
  drops them when another `?state=` shows (`app/WorkspacesRoute.test.tsx`).
- A composer's text lives in the page's draft book by chat id
  (`blocks/draftBook.ts`), outside `ui`, so a keystroke renders only its
  composer (R28, `app/WorkspacesTypingRenders.test.tsx`). A screen without
  a book starts one from `ui.drafts`. Key each `ChatPane` by its pane id.
- Transcript entries are memoised (`blocks/TranscriptEntries.tsx`, R28):
  keep their props stable.
- A sample chat's Send goes to the store's `send`; a failed send keeps the
  draft (`WorkspacesSendDraft.test.tsx`).
- A press on Send never takes focus from the box
  (`blocks/useSendKeepsFocus.ts`). Never disable the box while a send is
  pending; a disabled field closes the iOS keyboard
  (`app/WorkspacesSendKeepsFocus.test.tsx`).
- A send empties only the sent chat's draft, and only while it holds the
  sent text (`DraftBook.clear`); a later miss restores to that chat only.
  `WorkspacesPage` merges each ui change into the ui shown now.
- Every reply's Copy goes through `onCopy` to `WorkspacesPage`
  (`copyText`); a fault reports the clipboard's error only, never the text
  (`app/WorkspacesReplyCopy.test.tsx`).
- The screen lays out by width (`ViewportFrame`): `data.phone` draws
  `WorkspacesPhone` at phone width, and at tablet width with
  `data.tabletList`; else desktop. `WorkspacesScreen` keeps `ui` above
  both (`WorkspacesLayout.test.tsx`).
- Each workspace keeps its own layout in `ui.layouts` (R6,
  `blocks/workspaceLayout.ts`); a change affects only the shown workspace
  (`WorkspaceTabSwitch.test.tsx`).
- Sticky bars (d-107): header and composer stay in view through the
  library's `ScrollFrame` (`app/WorkspacesStickyBars.test.tsx`).
- On the phone the tab bar overlays the list's foot (`tabBarOverlay`) and
  the last workspace scrolls clear of it (`app/PhoneTabBar.test.tsx`).
- The phone's chat and New chat are each one `ScrollFrame` straight in the
  AppShell detail, as only that frame's footer docks on the keyboard (R20,
  `app/WorkspacesChatDock.test.tsx`); name it with `blocks/frameRegion.ts`.
  On the keyboard the composer ends 8 above it on the phone (M10) and 16
  on the tablet (T4) (R36, `app/WorkspacesKeyboardGap.test.tsx`).
- The app does not size the screen to the area above the keyboard; that
  is the "Phone keyboard" row of `LIBRARY_GAPS.md`.

## Folders

- [screens/AGENTS.md](screens/AGENTS.md): read before you change a layout
  or a story.
- [blocks/AGENTS.md](blocks/AGENTS.md): read before you add or change a
  block.
- [states/AGENTS.md](states/AGENTS.md): read before you add a state for a
  Figma frame.
