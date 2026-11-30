# contract/src

One file for each area of the API, named after the area in camelCase,
with its `*.test.ts` beside it. `index.ts` exports each name. Each rule
below is proven by the area's test unless it names another.

## Rules

- A schema is Zod, and its type is `z.infer` of it, exported under the
  same name; never write the type by hand.
- Each request body below is a strict object; so are the Artifacts
  objects and the Projects pin and drift run bodies.
- An ID that the server makes is a branded schema in the IDs file. A
  workspace or chat ID holds its machine ID before a `/`
  (`mac-mini/w17`), so IDs stay unique across machines. An item that
  could name a path or a link (artifact, inbox item, toolkit item or
  file) is named by a hashed ID. Only `GET /api/files/raw` takes a path
  (`FileRawQuery`).
- A live event wraps its data in the event envelope: source, sequence
  number, type and data. Each source has its own sequence numbers.
- A live event says what changed, not the new list: a client reads again
  on `workspaces.changed` (and each time the stream opens),
  `inbox.changed`, `toolkit.changed`, `projects.changed` (data `{}`: read
  the project and its CI numbers again), `queue.changed` (the slug only),
  `architecture.changed` (slug and scope only) and `qa.changed` (the
  project).
- Every error response and SSE `error` event is an `ErrorBody`: a `kind`
  from the `ErrorKind` union, a client message with no path or login,
  and the request ID (d-115, `errors.test.ts`). A new kind gets a status
  in `errorStatus`.
- A `ClientErrorReport` holds only its listed fields, so a report carries
  no page text or app state (`clientErrors.test.ts`).

## Layout and workspaces

- A layout names each pane by its chat ID, never a herdr pane ID;
  `TabLayout` checks that its chats are its panes in tree order and that
  the focused chat is in the tree. `zoomed` says the tab shows only its
  focused pane (`layout.test.ts`).
- Layout writes: focus is empty, zoom has `zoomed`, swap the other chat's
  ID, close a `confirm` that must be the closed chat's ID, a move a tab,
  a direction and an optional `beside` chat, a split a direction, and a
  ratio a tab, the path to its split and a ratio from `minSplitRatio` to
  `maxSplitRatio` (0.1 to 0.9, as herdr keeps them).
- Edits (R41, R42, `workspaceEdits.ts`): a rename takes a trimmed `Label`
  of 1 to `maxLabel` (64) characters with no control character; a chat's
  rename sets its pane's label, never the agent's herdr name. A new
  workspace takes only an optional `Label` ("untitled" when none), never
  a folder. A close asks for the workspace's ID and the number of chats
  the page listed. An order names each workspace or chat once. A move to
  another workspace answers with the old and new pane ID and
  `sourceClosed`; the page follows the chat ID. A fork takes only an
  optional name, direction and `createId`, never a session or a flag. A
  workspace that cannot take a
  close or an order is 409 `workspace-not-ready`.

## Transcripts and chat input

- A transcript read takes an optional `TranscriptQuery`: a `limit` of 1
  to `maxTranscriptEntries` and a `before` entry ID; the answer is in
  transcript order, and `earlier` says older entries exist. An unknown
  `before` is 409 `chat-not-ready` `entryNotFound` (`transcripts.test.ts`).
- An entry's ID is stable in its chat; a change event replaces the entry
  with that ID or adds it at the end, and `added` names the new ones. A
  client leaves out a changed entry it does not hold, as it is older.
- A tool entry has a name and a short target, never its arguments or
  result; the server adds its `ToolKind`, a title and a one-line label
  from the call's own description (R32). A user entry sent with files has
  `files`: names, never a path. An error entry is a slash command's error
  output, text only, at most `maxErrorText` (500) characters.
- A note entry (R46) is a harness input, never the owner's prompt: a
  `NoteKind` (`task`, `peer`, `hook`) and at most `maxNoteText` (200)
  characters. Only a `peer` note may have a `message` (R55): the sender's
  chat name (null when none), `via` (`message` or `prompt`) and the text,
  cut as a user entry's. A reply a Stop hook sent back has `replacedBy`,
  the ID of the reply after the hook's note (R62).
- A "/" list (`ChatSkillsResponse`) names each skill as typed after "/",
  never a path, with a one-line description and its source
  (`skills.test.ts`).
- A prompt holds only its text and at most `maxAttachments` upload IDs;
  the text may be empty only with a file and goes to the chat and nowhere
  else. Stop and input clear are empty objects. A command is `compact`
  with at most one line of instructions, or `clear`; the instructions go
  to the chat as a prompt's text (`prompts.test.ts`). A prompt may carry
  the page's `sendId`; its `SendResult` (`pending`, `sent`,
  `notSubmitted`, `notSent`, `unknown`) holds no text.
- An effort request is `{ effort }` with a `KeyEffort` (never `max`, which
  the keys do not reach).
- A start request (`newChats.ts`, `newChats.test.ts`): kind `claude`, a
  name of herdr's form, a `ModelAlias` and a place (beside a chat, a
  workspace's new tab, or a project by `ProjectSlug`, NCC-129), never a
  path, a flag, tags or a first message. The answer gives the pane, the
  chat once it has a session, and the state. A model restart is a
  `ModelAlias` and a `confirm` that must be the chat's ID; it answers the
  chat and a start state, or `failed` with the `SessionId` to resume in
  the terminal.
- An upload request holds the file's name, size and type only; the file
  goes up in chunks of the size the server gives, at most `maxUploadBytes`
  (1 GiB), and the name never goes into a log line or an error body
  (`uploads.test.ts`).
- A side question (`sideAnswers.ts`) holds the question only (trimmed, 1
  to `maxSideQuestion` (4000) characters), never a session, a model or a
  flag. Its `SideId` is 16 hex characters. A `SideAnswer` holds the whole text so far, cut at
  `maxEntryText`, and a state (`answering`, `done`, `failed`, `timedOut`,
  `stopped`). A chat that cannot take one is 409 `chat-not-ready`
  `noSession` or `sideBusy` (`sideAnswers.test.ts`).
- A dialog (R69, `paneDialogs.ts`) is the one place the contract carries
  a screen's text (d-125, an exception to d-110), as the owner must see
  it to answer. Its `id` is a hash of the text, `options` (1 to 9, each a
  number, a label and an optional `detail` that says more than the label)
  is there only when the server read the list for sure, and `raw` is at
  most `maxDialogChars`. An answer is `{ id, n }` only, never a key, sent
  only when the screen still shows that dialog and option, else 409
  `chat-not-ready` `dialogChanged`. Logs keep the ID and the number,
  never the text (`paneDialogs.test.ts`).

## Push, Artifacts, Inbox, Toolkit and files

- Web Push (d-118, `push.ts`): a subscription is the browser's `toJSON()`
  (an https endpoint, base64url keys) and an optional `preview` (absent
  is true). A payload holds the chat ID, its name, its workspace's name,
  the event (`needsYou` or `done`) and `body`: null, or one preview line
  of at most `maxPushBody` (140) code points from the last reply or the
  tool the chat waits on, never a code block, a file's text or a tool
  result. The largest payload stays under the 4 KB Web Push record. A
  subscription saved with no `preview` key gets `LegacyPushPayload`
  (sw.js version 2's {chat, name, event}) until the page saves it again.
- Artifacts (R26, R27, `artifacts.ts`): an `ArtifactId` is 16 hex
  characters of the link's sha256. A found artifact (`foundBy:
  'session'`) has an https claude.ai link and the chat that published it;
  an owner link is any https link. An add of a known link answers 200
  with that entry, not an error.
- Inbox (R20, f-003, `inbox.ts`): an `InboxId` is 16 hex characters of a
  server-made sha256. A chat item may take snooze, done and dismiss; a
  brain item takes none (409 `inbox-read-only`). `needsYou` marks what
  waits on the owner, and `counts.needsYou` is the tab badge. A record's
  text goes only in the detail's `body`; no prompt or transcript text in
  an item. A brain item's `origin` (`{ chat, live }`) is the chat that
  filed it; a chat item, a record with none and one of another machine
  have null, and a chat not live is `live: false`, never an error. Its
  `workspace` is its project's live workspace, else null; a chat item has
  null (R49).
- Toolkit (R21, `toolkit.ts`): read-only items of the shared toolkit
  (`scope` `shared`, project null) or one project's (`project`, its
  folder name); `path` is relative to the toolkit root, never local.
  Links may cross scopes. File text goes only in an item's `main` or a
  file's body, at most `maxToolkitFileText` characters.
- Files (`files.ts`): a `FileRoot` (the brain or a chat ID) indexes git's
  tracked files as `RootFilePath`s named by `FileId`; file text only in
  `FileTextResponse`; `FileRawQuery` takes a root and path or an
  `AbsoluteFilePath`.

## Projects app (f-008)

- `projects.ts`: a project is named by its `ProjectSlug` (its brain folder
  name) and an idea by its record's UUID (`IdeaId`), never a path. The
  one exception is `IdeaDetailResponse.file` (`IdeaFile`,
  `ideas/<name>.md` with one plain name, or null): the server makes it
  from the folder entry's name, never from the record's text, and it
  never goes in a URL, a log or an error body.
- An idea detail also gives the record's `created` time and its
  `source` kind (`IdeaSource`: `chat`, `capture`, `inbox` or `other`,
  never its text), each null when the record has none, and `links`: the
  idea, decision and feature records its body links to (`IdeaLink`: a
  kind, a title, and an idea's ID or a `d-NNN` or `f-NNN` ref, no path),
  at most `maxIdeaLinks`.
- A repository gives its GitHub owner and name, or null off GitHub; a PR
  or release link is an https github.com link only. An idea with no
  `tags`, `kind` or `state` has no tags, kind `idea` and state `open`.
- A `DriftRun` lists findings only when its result is `findings`; each
  path is relative to the root of the chat tree.
- A `RepositorySection` gives visibility, newest release, open PR and
  worktree counts, each null when not read or off GitHub, and `unread`
  names the parts not read.
- `RepositoryCi` gives CI numbers since `since` (30 days, or the oldest
  run one read gives), each time null (never 0) with no data. In the CI
  response, `ci` null with `reading` false means not read; `ci` null with
  `reading` true, the first read runs; `ci` with `reading` true, a
  refresh runs. `readAt` is null exactly when `ci` is null. Each job's
  `url` is an https github.com link or null (NCC-212).
- A `RepositoryDriftRun` has the snapshot's commit and findings of a
  strict `AgentsMdKind` with a `RepositoryPathOrRoot` ("." or a
  `RepositoryPath`, the one schema of a path in a repository, with no
  control character or backslash), the first `maxDriftFindings` and a
  `total`.
- A create or edit body holds a one-line name and purpose (no control
  character, the contract's limits) and one of the library's project
  icons (`projectIconNames`, `ProjectIconName`, which web's icon map
  satisfies) or null, never a slug or a path. An idea state body is `parked` or `open` only.
- The Queue (`queue.ts`): a `QueueItemId` is 16 hex characters of a
  server-made sha256, an issue a `QaIssueId`, a priority an integer 0 to
  4, and a PR is `local` exactly when it names no issue. A PR's `owner`
  is the live chat that works in its branch's worktree, by its chat ID
  and title only, never a folder or a branch, or null. The Queue lists
  every PR of the project's detail with no cap of its own, and `unread`
  names the repositories whose PRs did not read.
- Architecture (`architecture.ts`): a scope is `@system` (which no
  `RepositoryId` parses) or a repository's ID. A diagram is a strict
  model of parts (a shape, `ours`, a type line and an optional boundary),
  boundaries and labelled arrows; a refine checks each named arrow and
  boundary is in it. A folder or file part's name is a `RepositoryPath`,
  the one place besides a drift finding where the contract carries a
  repository path. Each text and list has a maximum. A scope's state
  gives its commit (40 hex) and time or null, `stale`, `running` (in
  memory: false after a restart) and `failed` (the last failed run's time
  and `ArchitectureFailure` code of letters, digits and "-", in memory,
  cleared only by a good run). A regenerate while another scope runs is
  409 `architecture-busy`. A System part may have a `where` line for its
  Parts row. `SystemFacts` is the brain's strict `facts/system.json`
  (NCC-210): the machine's name, the parts no repository shows, notes by
  part ID and arrows, each capped.
- QA (`qa.ts`): an issue is named by its Linear key (`QaIssueId`, such as
  `NCC-12`), so a path word such as `stop` is never one, and a draft by a
  16-hex `QaDraftId`. An item's launch URL is https on a tailnet host
  only (a name under `tailnetSuffix`), never a path. An after-merge item
  is on the served app (`servedApp`), and no other item is. A comment's file is a
  `QaFileId` the page reads from the server, never a Linear link. A draft
  holds text or upload IDs and a review the answer only. A launch that
  cannot start is 409 `qa-not-ready` with its reason; a Linear fault is
  `linear-bad-reply` (502) or `linear-unavailable` (503).
