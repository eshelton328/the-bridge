# services

What the server does, in the app's own terms, and the ports it needs
from the outside world. Each rule is proven by the file's `*.test.ts`
unless it names another test.

## Rules

- A port is an interface in this folder, such as `AgentPort` in
  `agentPort.ts`: the only way the server reaches agents (d-110). A new
  outside system gets a new port here and its adapters in
  [../adapters/](../adapters/AGENTS.md).
- A service imports ports, never an adapter; `../main.ts` and the tests
  pass the adapter in.
- A failure the caller expects returns a `Result` from `@bridge/shared`
  (d-084); it does not throw.
- No polling (d-112): a service reads a port when a request or a
  subscription asks.
- With `brainReadOnly` in the config (`BRIDGE_BRAIN_READ_ONLY=1`, a QA
  build, NCC-202), `../main.ts` must give a `BrainWrites` whose each
  write fails, and no port may write in the brain folder. A PR that wires
  a brain write into `main.ts` adds the test of this.
- A fault of the Artifacts store, the Inbox, an Architecture run or a
  repository drift run is its code only in a log. The Artifacts, Inbox
  and Projects services make one store change at a time.

## Live events and transcripts

- `liveEvents.ts` shares one port subscription among all clients of
  `/api/events`, so with no client open (and no push subscription stored)
  no herdr stream is open. It opens its watches with the first client and
  closes them with the last. It sends `inbox.changed` after each
  `chat.status` and `workspaces.changed`, after each owner's mark and on
  each Inbox watch change; `projects.changed` on each projects watch
  change; `architecture.changed` at each diagram run's end.
- `transcriptEvents.ts` watches one chat per open transcript stream and
  reads it again on each change; it reads once when the stream opens,
  after the watch is ready, so no change is lost. A read after a list
  change that finds no such chat ends the stream with `gone`.

## Chat actions

- `uploadStore.ts` is the port for files attached to a prompt; `uploads.ts`
  lets only a Claude chat take one and sends a prompt with each file's
  path below its text; the transcript reads those lines back as names.
- `layoutWrites.ts` sends a close to the port only when its confirm names
  the chat, and a ratio only for a tab of the workspace in the path.
  `workspaces.ts` sends a workspace close only when its `confirm` names
  the workspace (R41).
- `sendResults.ts` keeps each send-ID prompt's result (pending, sent,
  notSubmitted, notSent = refused before any text was typed, or unknown =
  the chat may hold the text: a herdr failure, `inputNotEmpty` or
  `inputUnreadable`) for 10 minutes, at most 500, with no text.
- `newChats.ts` keeps each `createId` start's answer for 10 minutes, at
  most 500: the same ID gets that answer, or `duplicateCreate` while the
  first runs or after it failed in herdr (it may have made a pane). A
  refusal (`notFound`, `folderNotAllowed`, `nameTaken`) made nothing, so
  it frees the ID. A fork takes the same rules. A project start takes
  only a slug of the brain's project list (else `notFound`; a list fault
  is 500 and frees the ID); a kept create ID answers with no list read.
- `restarts.ts` holds an in-memory lock per chat with a model restart: a
  confirm of another chat is `notConfirmed` with no port call, a second
  restart is `restarting`, a restart waits for no other request in
  progress (`busy`), and no request enters while a restart runs.
- `sideAnswers.ts` keeps side answers in memory: one question per chat
  and three in all (`busy`), each stopped after 120 s (`timedOut`) or by
  the owner (`stopped`, which aborts the port's run), text cut at
  `maxEntryText`, the last 20 answers kept, never a running one.

## Push

- `push.ts` is the port of the Web Push keys and subscriptions (d-118),
  the hosts a subscription may name, and `PushSeen`.
- `pushNotifier.ts` pushes to each subscription when a chat's status
  becomes `needsYou`, or goes from `working` to `done` or `idle`, unless a
  page was seen in the last 30 s; a 404 or 410 subscription is dropped.
  A push names the chat's workspace; for a `preview` that is not false it
  adds one line (`pushPreview.ts`): the first sentence of the last reply
  for `done`, the tool waited on ("Wants to run: pnpm") or the last
  question for `needsYou`, plain text cut at a word to 140 code points,
  and no line when the text is empty or looks like a secret
  (`looksSecret`, the server's one list of secret shapes). The
  transcript is read only when a subscription wants the line; the line
  and the workspace name never go into a log. It watches agents only
  while a subscription is stored, and opens the watch again 5 s after the
  agents stop answering.

## Artifacts and Inbox

- `artifacts.ts` (R26, R27) and its ports, the finder and the store: a
  list adds what the finder found since the last list (a new link with
  its chat and `foundAt`, a republished one's newer title). An ID is the
  first 16 hex of the link's sha256. A known owner link answers its entry
  (`added: false`); a removed entry stays removed so a find does not add
  it again, and an add brings it back. After each list whose save
  succeeds it calls the scan's `keep`, so the finder saves its cursor
  only for artifacts the library holds.
- `inbox.ts` (R20, f-003, `inbox.test.ts`, NCC-138): a chat that needs the
  owner is a question on the badge, a done chat a review off it, any
  other status no item. A chat item's ID hashes the chat, its status and
  its turn's end, so a mark holds for that turn only and a mark of an
  ended turn is dropped. A chat item with no known turn end takes no
  action (a mark could hide its next turn); its time is when the server
  first saw the status. A snooze takes an item off
  the badge until its time. A brain item is read-only.
- A brain item's origin chat (R49) is `<machine>/<session>` of its origin
  keys (this machine when none named), `live` when the list has it now;
  one of another machine is null. Its `workspace` is
  `projectWorkspaces`' for its project, else null. A chat item's
  `project` is its pane's `project` tag (d-120, via `chatTagsOf`) only
  when the brain lists that slug, else null; no tag value is logged.
- A read asks turn ends once for all waiting chats; lists that cross
  share one build that has not started to read; an act moves a version,
  so a list after it builds again.

## Projects app (f-008)

- `fileStore.ts` is the port of git's tracked files in a root; `files.ts`
  gives each an ID and reads text only from the index (`files.test.ts`).
- `branchOwners.ts` is the port of the Queue's PR owners (R11): by
  repository and branch, the first agent chat in the workspaces' order
  whose pane folder is that branch's linked worktree (never the clone or a
  detached worktree). The service passes IDs, never a path; a herdr or git
  fault is its code only (`projects.ts` `owners`, `../routes/projects.test.ts`).
- `projects.ts`: the slug is checked against the brain's list before any
  read. Pinned cards come first. Each repository's PRs are kept and
  crossing requests share one run (`keptPulls`; a failed first run is not
  kept). A read gets the kept answer at once; one older than 30 s also
  starts a background run, whose new PRs call the `watch` listeners
  (`projectsPulls.test.ts`). A run that throws is failed; a failed
  background run keeps the old answer, so while gh fails a merged PR
  still shows.
- Park and Reopen (R17) write through `BrainWrites.setIdeaState` with
  `updated` to the second, then read the idea's row; a state that changed
  calls the `watch` listeners, so clients get `projects.changed`.
- A drift run keeps the project's lines and each line that names no
  listed project, such as "missing folder: projects", so such a check is
  never a clean run (`findingsFor`, NCC-216); one check
  runs at a time; a failed check is a `failed` run
  (`projectDrift.test.ts`, `../routes/projects.test.ts`).
- A project's chats are the panes tagged `project=<slug>`, in the
  workspaces' order; only `project`, `area` and `role` tags with a
  slug-shaped value are kept (`chatTagsOf`), and no tag value is logged.
- The Repositories tab joins each `project.yaml` repository with its
  GitHub facts (kept 5 minutes, `keptFacts`) and its PR and worktree
  counts; a part that does not read is named in `unread`, never a fault.
- CI numbers (`repositoryCi.ts`) count a run as the push or pull_request
  workflow runs of one commit, the newest run of each workflow only,
  timed by its longest run, with job medians from the newest 10 green
  ones. A request gets the kept answer at once (memory or `CiStore`, so a
  restart is not cold); with none, or one 10 minutes old, it starts a
  background read. A read that throws is `threw`; a failed read keeps the old answer, and no read of
  that repository starts for 10 minutes after one, so a GitHub fault and
  its event never loop. Watchers hear each read's end, good or failed.
  The store is pruned only after a project list read that succeeded.
  `ciLog` logs each part's time with no owner or name.
- A repository's drift run syncs its snapshot and runs the `agents-md`
  check under one lock per snapshot (`snapshotLock.ts`, shared with the
  Architecture runner), so a sync never changes files a check reads; a
  second run of that snapshot while one waits or runs gets its answer.
  Off GitHub, a sync fault or a check fault is a `failed` run with its
  code for the log, never a fault.
- `architecture.ts`: scopes are `@system` and each `project.yaml`
  repository. One run at a time over all projects: a regenerate of the
  running scope joins it, another scope is `busy`. A failed run's time
  and code stay in memory as `failed` until a good run (an unknown code is
  `unknown`); `running` is in memory only. Each text has every C0 and C1
  control and bidi character (U+202A to U+202E, U+2066 to U+2069) made a
  space; only a model the contract takes with a 40-hex commit is kept;
  pruning follows only a successful list read; a log keeps the code only.
- `architectureRunner.ts` syncs and reads a repository scope's snapshot
  under its lock with a `SnapshotReader`; a repository off GitHub fails
  `no-github`. `@system` reads the facts first (a fault ends the run
  before any sync), then each GitHub repository's model, one lock at a
  time; its commit is the first repository's, and a project with none on
  GitHub fails `no-github`.
- `systemDiagram.ts` joins the System container view: each Web app or
  Server package is a container in the machine's boundary, a repository
  with neither one package part, which keeps its packages' arrows to
  outer parts, and an outer service stays outside. A container's ID keeps
  the package's whole folder ("apps/web"), each character the contract
  refuses made a "-", unique with "-2". A facts arrow or note that names
  no part is `bad-facts`, never dropped; the repositories together over
  the part or arrow cap are `too-large`; texts and the boundary label are
  cut at the text cap, the machine ID kept.
- `systemFacts.ts` is the read-only port of a project's System facts
  (`facts/system.json`): null with no file, `bad-facts` for a file the
  schema refuses, so a run fails in view and never draws an empty
  diagram.
- `architectureRules.ts` makes a repository's first diagram from its
  `package.json` files and tracked paths, as data: keys read with
  `Object.hasOwn` and `Object.entries` only, no `__proto__`; parts and
  arrows sorted by path and cut at the contract's caps, so one commit
  gives one model. The layer, system and package rules are in the file.
- `qaAsk.ts` reads the newest Linear comment whose first line is
  `QA check` as data: its `Repository:` counts only when `project.yaml`
  lists it, its `PR:` only as a positive integer of that repository, its
  numbered lines are the steps, cut to the contract's limits. `QA answer:
  <Approved|Changes requested|Denied>` is an answer only when its comment
  ID is one the server recorded when it posted it (`recordedPosts`): the key is the
  owner's, as is each agent chat's Linear access, so the author cannot
  tell them apart. No comment text goes into a log.
- `qa.ts` lists the `Branch` issues in QA and the `Main` issues in Done
  with no answer, of the project's `linearTeam`. A read is kept 30 s from
  its end and shared while it runs; a failed one is not kept. A comment
  time that is not ISO is left out; with no key a read is `unavailable`.
  One row `QaItem` refuses makes the list `badReply` (502), never a
  dropped row, as a dropped row would hide an issue that waits for the
  owner (`../routes/qa.test.ts`). The port's Queue read goes through the
  same `kept`, by team and sorted keys (`qa.test.ts`).
- An item's page (`qa.ts`) has the row, the newest ask's steps and the
  threads (`threadsOf`): comments that are not an ask or an answer, each
  reply under its thread's first comment, in time order; a reply to an
  ask, an answer or a comment not read starts its own thread. The author
  is "You" only for a comment the server posted, else "Agent", never
  Linear's name, as the key is the owner's.
- `brainWrites.ts` is the port of the brain's writes (increment four) and
  `slugOf`, the slug of a project name. A create makes no GitHub
  repository and no Linear team or project, and tells the projects
  watchers, so `/api/events` sends `projects.changed`. The server only
  commits in the brain; `brain-sync push` in `autocommit.sh` pushes main
  later.
- `queue.ts` is the Queue (increment four, R9 to R11, R14): the open PRs
  of the projects service's `get` (no GitHub read of its own), each with
  the issue of the team that its branch names (`issueOfBranch`, else
  `local`), its priority and its owner (`projects.ts` `owners`). "In
  progress" goes by the issue's project priority, then the issue's (1 to
  4, then 0), then the local PRs, in a stable sort; "Up next" by project
  priority, each project's issues by issue priority, at most
  `maxQueueIssues`. An item's ID hashes its key (`pr:<repo>#<number>`,
  `project:<id>`, `issue:<key>`). No team is `noTeam` with no Linear read;
  a Linear fault (or no key) is `notRead`, and an owners fault gives each
  row a null owner; both still answer (`queue.test.ts`).
