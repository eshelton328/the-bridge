# adapters

One real adapter and one fake for each port in
[../services/](../services/AGENTS.md). A real adapter's name starts with
what it talks to (`herdr…`) and its fake's with `fake…`; a low-level
client of a socket or a file sits beside them. The rules below say what
must hold; the file named and its test hold the mechanics (retries,
timings, parsing). Unless a rule names another test, `herdrAgents.test.ts`
proves it.

## All adapters

- herdr pane IDs, key presses and terminal text never leave this folder;
  an adapter turns them into the app's terms (d-110).
- An adapter reads only when a request or a subscription asks; no timer
  polls herdr or the disk (d-112).
- Each port has one contract suite (`<port>Contract.ts`), run by the real
  adapter's test, the fake's test and `e2e/` on a real herdr. A new
  behaviour of a port goes into the suite, not one adapter's test.
- Tests here use a fake socket, never a real herdr.
- A herdr reply the contract cannot hold is `badReply`, never a throw; a
  status herdr adds later is the chat's `unknown`, logged once.
- Nothing logs transcript text.
- `diskArtifacts.ts` (`library.json`), `diskPush.ts` (`vapid.json`,
  `subscriptions.json`) and `diskProjects.ts` (`pins.json`, `drift.json`)
  keep 0600 files in a 0700 folder beside the database, each replaced in
  one rename. A fault of `diskArtifacts.ts` or `diskPush.ts` gives its
  errno code only. A `library.json` the schema rejects is `EBADDATA`,
  never an empty library, so no save writes over it
  (`diskArtifacts.test.ts`); a bad pins or drift file is `EBADDATA`
  (`diskProjects.test.ts`).

## herdr list and events

- Every pane is a chat: Claude or Codex is an agent chat, any other a
  shell with its program as the model (`pane.process_info`). A shell
  sends only process names, never an argument or its terminal title
  (they can hold a token or a path). An agent the adapter does not drive
  (such as gemini) lists as a shell, but no write finds it.
- A chat's `pane` is a hash of the machine and herdr's terminal ID, never
  herdr's own ID; it stays for the pane's life, also across `/clear`
  (which gives a new chat ID).
- A layout names each pane by its chat ID; a leaf's folder stays here.
  The list gives a pane's label as its chat's title before the agent's
  own title.
- A refused `events.subscribe` (`pane_not_found`) re-reads the list and
  subscribes again, at most 5 times in a row, and ends no stream; a
  transcript stream ends only as `gone` when its chat leaves the list.
- Tab, focus and split events become one `layoutChanged` per workspace per
  burst (100 ms quiet, at most 500 ms); one with no workspace re-reads the
  list.
- herdr sends no event when a pane's Claude session changes, so the list
  stream watches each listed session file's folder: a new `.jsonl` no
  listed chat has re-reads the list (`workspacesChanged`).
- A tag write sends no `workspacesChanged` (the stream does not take
  `pane.updated`), and herdr keeps no tag over its restart. `chatTags()`
  reads one `pane.list`; a map it cannot read is no tags.
- `projectWorkspaces` (R49) maps a project to the first workspace with a
  pane whose real folder is under `<chat root>/projects/<project>/`; no
  path leaves the adapter.
- `turnEnds` is a Claude chat's session file change time, null for a
  Codex chat, a shell or no file (`agentPortContract.ts`, NCC-138).

## Claude session files

- A transcript comes from the chat's own session file only, read from the
  end, at most the last 64 MiB; a `before` entry not found is
  `entryNotFound` (`claudeTranscript.ts`, `claudeTranscript.test.ts`,
  `agentPortContract.ts`).
- Entries hold prompts, reply text and each tool call's name and target,
  never thinking, a tool's arguments or its result (`toolTarget.ts`). A
  tool's label is the first line of its own `description` field, at most
  120 characters, the only argument read (`toolLabel.ts`, R32).
- A prompt is only text the owner typed or pasted (R46): `origin.kind`
  "human", or an old line with no origin and no `isMeta`. Upload lines
  become `files`, names only.
- A harness input is a `note`, judged by the line's marks, never by words
  in its text: a task notification, a peer message (R55), a whole
  `<agent-prompt from="NAME">` text (`via` `prompt`; other text with the
  tag stays the owner's) or a Stop hook rewrite. A Stop hook's draft
  reply gets `replacedBy` (R62). Any other meta line or origin shows
  nothing. A note text is one line of at most 160 characters, never cut
  inside a surrogate pair.
- A slash command's stderr is an `error` entry, text only, at most 500
  characters; its stdout and a compact summary are not entries.
- A transcript watch is an `fs.watch` on the session file itself (a macOS
  folder watch can lose a write as it starts) plus a herdr status stream,
  with no timer; a failed watch ends the stream as `unreachable`.
- The "/" list (`claudeSkills.ts`, `claudePlugins.ts`, R34,
  `claudeSkills.test.ts`) reads only front matter (16 KB), at most 500
  items, from the owner's and each folder's skills up to the repository
  root (not home) and the turned-on plugins. The files are only read.
- `contextUsed`, `effort` and `modelId` come from the session file and
  Claude Code's settings (`sessionFile.ts`, `claudeSettings.ts`, which
  only reads); the session read goes back at most 16 MB from the end; a
  model with no known window gets `null`, and a Codex chat
  and a shell get `null` for effort and model (`sessionFile.test.ts`,
  `claudeSettings.test.ts`).

## Input to a chat

- A prompt or a stop goes only to its own chat's pane. A shell, a
  `blocked` chat and, for a stop, a chat that does not work get nothing.
  A pane gets no second Escape within 2 s (it opens the rewind menu).
  A herdr error on an input keeps only its code, never its message, which
  could quote the prompt.
- A prompt never joins other text: a box with text is `inputNotEmpty`,
  a screen with no box found is `inputUnreadable`, and nothing is sent
  (`claudeInput.ts`, `agentPortContract.ts`).
- The adapter clears a stopped prompt that Claude Code puts back only
  when the box holds the last prompt it sent, which it keeps as a SHA-256
  hash, never as text; other text stays.
- After a prompt the adapter checks the box: a prompt still there is
  emptied and answered `notSubmitted`; text it cannot match or remove is
  `inputNotEmpty`; a queued prompt is `sent`. `prompt sent` logs step
  times and the outcome, never text.
- A prompt may use the open list stream's cached pane and status; a
  cached pane that fails before any text is typed re-reads the list once
  and sends again.
- After `/model` on a chat with history, the adapter confirms the
  "Switch model?" dialog with one Enter only when "Yes, switch" is picked,
  else `inputUnreadable`. It never types into an open dialog.
- A dialog (R69, d-125, `claudeDialog.ts`) is read only for a `blocked`
  Claude chat with no input box; options come only from one choice list
  numbered from 1, never "Type something." or "Chat about this". An
  answer is sent only when the screen's ID and option still match, else
  `dialogChanged`.
- A command (`/compact` with one line, or `/clear`) goes to an idle Claude
  chat only, with the prompt's box checks; a chat that is not idle or done
  (working, or a state herdr does not name) gets `working` and a Codex
  chat `noCommands`, with nothing typed.
- An input clear empties a Claude chat's box and reads it again
  (`cleared` or `inputNotEmpty`); the text is never returned or logged.
- An effort change goes to an idle Claude chat with an empty box only, as
  the effort keys, never `/effort` or `/model` (they save the owner's
  default). It is `set` only when the screen shows the level, else
  `effortNotConfirmed` (`claudeInput.test.ts`).
- A model restart (`claudeArgs.ts`, `claudeArgs.test.ts`) reads the
  command line as an argument list: the program must be `claude` and each
  token a listed flag; it refuses any other token, a permission-skipping
  flag and `bypassPermissions`. It restarts only an idle or done Claude
  chat with an empty box (a chat that is not idle or done gets
  `working`), reads arguments and folder from
  `pane.process_info` (never the environment), refuses another folder
  (`folderChanged`) and resumes the same session. Once the old chat has
  ended, a failure is `failed` with the session and nothing starts again.
  Logs hold flag names and herdr codes only.
- After an effort change or a model restart the list shows the new value
  until the session file moves, and each open list stream gets
  `workspacesChanged`.

## Layout and workspace writes

- Never call `layout.apply`: herdr replaces the tab and its terminals, so
  every shell and agent in it ends.
- A pane close refuses a chat that works, waits for the owner or has a
  state herdr cannot tell; a pane already gone is `notFound`.
- A move inside one tab is `sameTab` with no call; a pane moves inside its
  tab only by a swap. A swap is two panes of one tab only.
- A rename calls `workspace.rename` only for a workspace that
  `workspace.list` names, or `pane.rename` for a chat, never
  `agent.rename` (R41, R42). An order that misses or repeats a workspace
  is `stale`, with no call.
- A move to another workspace is only for a workspace `workspace.list`
  names and an `idle` or `done` chat; the chat ID stays. A pane of a
  workspace the close guard calls `holdsServer` does not move.
- A workspace close (R41) uses `close_group: false`, never herdr's group
  close. It refuses another pane count than the owner saw
  (`panesChanged`), `holdsServer` for a pane whose name, label or title
  is guarded (`bridge-coord`, from `main.ts`) or whose process is the
  server or above it (`processAncestors.ts`, which runs `ps` with an argument list; a
  failed walk refuses too),
  and, after a second read, another pane set or a chat that waits or
  works.

## New chats, forks and side questions

- A new chat's folder must be inside the chat root (`BRIDGE_CHAT_ROOT`)
  as real paths, so a link or ".." cannot leave it (`folderNotAllowed`,
  nothing made); a name in use is `nameTaken`.
- A new chat's `agent.start` gets an argument list of `-n <name>` and
  `--model <alias>` only, never a flag that skips a permission; a fork
  adds only `--resume <session> --fork-session`.
  A blocked start is `needsYou`: the adapter sends no key and answers no
  prompt of it, such as the folder trust question.
- A project start (NCC-129) needs the real folder
  `<chat root>/projects/<slug>` (else `notFound`, never made) and tags the
  pane `project=<slug>` (source `ncc-tags`); a failed tag logs its code
  only.
- A fork or side question of a Codex chat, a shell or a session with no
  saved file is `noSession`, with no pane made.
- The side runner (`claudeSide.ts`, `claudeSide.test.ts`) runs `claude -p`
  forked with no session persistence, the model `sonnet`, only the tools
  `Read,Grep,Glob`, an empty MCP config (`--strict-mcp-config`) and
  `--restricted` (no owner hooks, allow rules or plugins), in the chat's
  folder with an argument list, never a shell. Its environment holds only `PATH`, `HOME`, `USER`, the locale,
  `TMPDIR`, the proxy and CA variables and `CLAUDE_CONFIG_DIR`: no
  `HERDR_` variable and no token. A run past 120 s is `failed`. A Code
  Mode session cannot resume with these tools (d-123), so it gets the
  chat's record on stdin before the question: its newest whole entries in
  at most 64 KB, in a fence of tildes longer than any in the record,
  marked as the chat's record and as data. The question goes on stdin. A
  failed run logs the exit, the signal and the last 4 KB of stderr, never
  the question. An abort sends SIGTERM, then SIGKILL after 5 s. The contract suite
  has no start or fork (they need a real Claude).

## Artifacts, Inbox, uploads, push and files

- Claude artifacts (R27, `claudeArtifacts.ts`,
  `claudeArtifacts.test.ts`) come from session files' `Artifact` publish
  calls whose result is an https claude.ai artifact link. A scan reads
  only new bytes, stops at 1.5 s or 1 GiB (`partial`), skips a line over
  8 MiB, runs one at a
  time, logs nothing, and saves its cursor only when the service calls
  `keep` after the library save. Code Mode chats write no such record.
- `diskInbox.ts` (R20, `diskInbox.test.ts`) reads inbox records as plain
  files of at most 256 KiB whose real path stays in the folder, never a
  symlink; the body goes only to a detail. `origin_session` (a UUID, with
  `origin_machine` when present) gives the origin chat (R49); a bad value
  or no session gives none. The marks are `inbox.json`, 0600, as
  `diskArtifacts.ts` keeps its file.
- Uploads (`diskUploads.ts`, `uploadStoreContract.ts`,
  `diskUploads.test.ts`) keep each upload in a 0700 folder with 0600
  files, keep only a safe file name with its extension, give a fault as
  its errno code only,
  never run a file and read bytes only to join chunks. A HEIC photo gets
  a JPEG copy (`sipsConvert.ts`: macOS `sips` with an argument list,
  never a shell). A chunk takes its place only at its
  full length. Each start removes an unfinished upload after 24 hours and
  a complete one after 7 days, with no timer.
- `diskPush.ts` keeps at most 10 subscriptions (`diskPush.test.ts`).
  `webPushSender.ts`'s VAPID contact is `BRIDGE_PUSH_SUBJECT`, else the
  public repository's URL, never a personal address, as each push service
  reads it; the TTL is 1 hour, and 404 and 410 are `gone`
  (`webPushSender.test.ts`).
- `diskFiles.ts` serves the brain root only: a tracked file (or a tracked
  symlink's tracked target) whose real path stays in the root, opened with
  no follow and no block, only when it is a regular file, up to the cap; git
  gets only PATH, HOME and LANG (`fileStoreContract.ts`,
  `diskFiles.test.ts`).

## Projects app (f-008)

- `diskProjects.ts` reads `project.yaml` as a plain file of at most 64
  KiB in a real folder, never a symlink, and names its CI and diagram
  files by a sha256, so no path comes from GitHub's text; a missing or
  bad CI or diagram file is no answer, never a fault
  (`diskProjects.test.ts`). A " #" outside quotes starts a YAML comment
  in a value. Each repository row the reader leaves out (a bad or
  repeated ID) is a `project row skipped` warning with the slug and the
  row number, and a record that lists rows but keeps none is
  `EBADDATA`, never a project with no repositories (NCC-211).
- The Linear key comes from the 0600 file `BRIDGE_LINEAR_KEY_FILE` names
  (another mode is `EMODE`) and goes only in the Authorization header;
  text is cut to contract limits before the schema reads it, and each
  fault is a code only. A reply's parent comes as Linear's scalar
  `parentId`. An issue with more than 100 comments is
  `badReply` `comments`, as its newest ask could be past them. A QA read
  follows at most 10 pages of 25 issues, else `too-many`, so each query
  stays under Linear's limit of 10,000 complexity points (NCC-225,
  `linearGraphql.ts`, `linearPortContract.ts`).
  The Queue read is three paged POSTs of one connection of 250 nodes, as
  Linear refuses a query over 10,000 points: the asked keys' priorities,
  the team's projects not completed or canceled, and their open issues.
- `projectIdeas.ts` reads plain idea files in the real folder only.
  `source` gives its kind only (`sourceOf`). Only a detail reads its
  idea's links: each relative `.md` link of the body, once, in body
  order, to `ideas/`, `decisions/d-NNN-…` or `product/features/f-NNN…`
  of the same project, read as a record of that `type` with a title and
  a real path inside the folder; any other link is left out
  (`projectIdeas.test.ts`).
- `diskSystemFacts.ts` reads `<brain>/projects/<slug>/facts/system.json`
  only as a plain file of at most 64 KiB whose real path stays in the
  project folder; a symlink out or a dangling one, bad JSON, a larger file
  or a file the schema refuses (two parts with one ID too) is
  `bad-facts`, and no file is null (`systemFactsContract.ts`).
- gh calls are read-only (`ghPulls.ts`, `ghRepos.ts`, `ghCi.ts`). A
  release link off github.com is no release; a search page marked
  `incomplete_results` is the fault `incomplete`. A CI job's page is
  GitHub's own `html_url` only when it is
  `https://github.com/<owner>/<name>/actions/runs/<run>/job/<id>` of the
  repository and run read, else null; the server never builds one
  (`ghCi.test.ts`, NCC-212); the owner and name match in any case. `ghPulls.ts` (`gh pr
  list`) and `projectDrift.ts` (`ncc check`) each run with an argument
  list, a time limit and only the variables it needs; a failed run is its
  code only. Each path of a check line is made relative to the root or
  starts with "~", and any other absolute path is "<path>" with its
  `projects/…` part kept (`ghPulls.test.ts`, `projectDrift.test.ts`).
- `gitSnapshots.ts` (`gitSnapshots.test.ts`) runs git with no hooks, no
  submodules, `core.symlinks=false`, no file or ext protocol, no global or
  system config, gh as the only credential helper, an argument list, a
  120 s limit and only
  PATH, HOME, LANG and GIT_TERMINAL_PROMPT=0; it never follows a
  symlink in place of a snapshot, and refuses with no call an ID or name
  that could leave its folder.
- `snapshotReader.ts` (`snapshotReader.test.ts`) lists the tracked files
  with `git ls-files -z --stage`: an argument list, no global or system
  config, no fsmonitor, a time limit and at most 20,000 paths
  (`too-many-files`). It opens only the `package.json` files outside
  `node_modules` that are regular files (100644 or 100755), each after an
  lstat and a realpath check in the snapshot, 1 MB each and 64 MB in all
  (`too-large`). The rules run in a worker with memory limits and a
  60 s limit (`architectureWorker.ts`) that gets only the bytes, the
  paths and the project's other repository IDs, and runs no git, child
  process or fs.
- `agentsMdCheck.ts` (R7, `agentsMdCheck.test.ts`) runs the brain's
  `agents-md` check as `python3 -I`, 60 s, only PATH, HOME and LANG; an
  unknown kind is `unknown-kind`
  and an unreadable line `EBADDATA`, never a dropped line.
- `herdrBranchOwners.ts` (R11) runs `git worktree list --porcelain -z`
  with an argument list, a 10 s limit, the clone
  `<chat root>/projects/<slug>/<repo>` as its folder and only PATH, HOME
  and LANG. It skips the clone itself and a detached worktree, and matches
  each other worktree to herdr's pane folders by real path; a missing clone
  has none. The fake and the real one run `branchOwnersContract.ts`.
- `diskWorktrees.ts` goes at most 8 levels down (a folder still unread
  past that is `too-deep`), follows no symlink and refuses a folder whose real
  path leaves the chat root (`diskWorktrees.test.ts`).
- `diskBrainWrites.ts` runs the project-setup `init` as `python -I` with
  an argument list, 30 s,
  only PATH, HOME, LANG and TMPDIR, and commits only the paths it wrote; a
  busy git is
  `busy` before any write, and a failed commit undoes the write
  (`diskBrainWrites.test.ts`). Park and Reopen (R17) edit only an idea
  record's top-level `state` and `updated` lines (`ideaFrontMatter.ts`),
  keep its other bytes and its CRLF, write in one rename and commit only
  that file as `chore(<slug>): park an idea` (or reopen) through the
  brain's hooks. A record another chat edits is `busy`; two records with
  one ID or a front matter it cannot edit is `EBADDATA`, with nothing
  written (`diskBrainWrites.ideas.test.ts`, on the brain's commit-msg
  hook or its copy `brainCommitMsg.sh`).
