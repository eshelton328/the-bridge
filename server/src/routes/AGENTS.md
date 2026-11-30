# routes

Thin Hono sub-apps, one file for each area, named after the area
(`<area>.ts`) and mounted under `/api/<area>` in `../app.ts`. Each
route's statuses are in its file and proven by the test named below.

## Rules

- A route reads the request, calls a service and returns its result. The
  logic goes in [../services/](../services/AGENTS.md).
- A route takes its services or ports as function arguments; it never
  imports an adapter.
- A route checks its output with the schema from `@bridge/contract`
  before it sends it (d-111). A new response or event gets its schema
  there first.
- No herdr terms here: a route never sees a pane ID, a key press or
  terminal text (d-110).
- A POST takes only JSON, checked with the contract in a hono `validator`
  so the typed client knows the body; malformed JSON is 400, not a throw.
  The JSON checks are in `jsonBody.ts`. A body with an unknown field is
  400.
- A chat or workspace ID in a path is URL-encoded; one with no machine is
  400 `invalid-input`, and an unknown one, or one of another machine, is
  404 `not-found` (`app.test.ts`). An artifact or inbox ID that is not
  16 hex characters is 400.
- A chat close, a workspace close and a model restart name their target
  in `confirm`: another ID is 400, with no call to the port.
- Never into a log line or an `ErrorBody`: prompt and command text,
  transcript text, file names and bytes, side questions and answers,
  push endpoints and keys, artifact links and titles, inbox titles and
  record text, dialog text. A store fault
  is 500 with its errno code in the log only. `ErrorBody` issues name the
  field and the rule.

## Events

- The SSE stream of `/api/events` sends an `open` frame with the retry
  time, then each event with its type as the SSE event name and its
  sequence number as the SSE id, and a `: ping` comment every 15 s
  (`ssePingMs`, `sse.ts`) so a proxy keeps a quiet stream open and the
  page can tell a server that is gone. The transcript stream pings too,
  and each stream clears its timer when it ends (`sse.test.ts`).
- A stream failure sends one `error` event with an `ErrorBody`, never the
  raw message, and ends it (`events.test.ts`, d-115).
- `POST /api/client-errors` checks the JSON content type, then the rate
  limit (by the login in lower case), the size and the contract, and only
  then logs, at error, or at info for an `OpaqueScriptError`; a 429 writes
  no log line (`clientErrors.test.ts`, d-115).

## Chats (`chats.test.ts`)

- `GET /:chat/transcript` pages with `TranscriptQuery` (`limit` 1 to 500,
  else 400); an unknown `before` is 409 `chat-not-ready` `entryNotFound`,
  so the page reads the newest page again. Transcript text goes only into
  the 200 body (`app.test.ts`).
- `GET /:chat/skills` (R34): built-in commands first; none for a Codex
  chat or a shell.
- `GET /:chat/transcript/events` answers 400 or 404 before it streams;
  each `transcript.changed` holds only entries new or changed since the
  stream opened. When the chat leaves the list (after `/clear` its pane
  has a new chat ID) it sends one `error` of kind `not-found` and ends;
  the page then follows the chat's pane.
- `POST /:chat/prompt` and `/stop`: 204 sent, 404 unknown chat; 409
  `chat-not-ready` for a shell, a chat that waits for the owner, or a
  stop to a chat that does not work; 409 `inputNotEmpty`,
  `inputUnreadable` or `notSubmitted` from the port. A prompt with the
  page's `sendId` keeps its result for 10 minutes, in memory, with no
  text (`sendResults.ts`): `GET /:chat/sends/:send` gives it, and a second
  prompt with that ID types nothing: 409 `duplicateSend`.
- `POST /:chat/input/clear` (`{}`): 204, or 409 `inputNotEmpty`, or
  `noCommands` for Codex.
- `POST /:chat/command` (`compact` with one line, or `clear`) types into
  an idle Claude chat only: 409 `working` while it works, `noCommands`
  for Codex, else the prompt's answers. After `/clear` the chat has a new
  chat ID on the same pane.
- Uploads (`uploads.ts`, `uploads.test.ts`): `POST /:chat/uploads` is 201
  with the ID and chunk size; 409 `shell`, 409 `noAttachments` for Codex,
  413 `too-large` over 1 GiB. `/api/uploads` takes chunks as
  `application/octet-stream` (`PUT /:upload/chunks/:n`), then
  `POST /:upload/complete` or `DELETE /:upload`. A wrong chunk or early
  complete is 409 `upload-conflict`, a HEIC that does not convert 415
  `unsupported-media`, a full disk 507 `storage-full`. A prompt's
  `attachments` must be complete uploads of its chat; the server adds
  "Attached files (read each one with your tools):" and one path a line
  below the text. A chunk of 8 MiB passes the Vite proxy and Tailscale
  Serve.
- Pane writes: `/focus`, `/zoom`, `/swap`, `/close`, `/split` (201 with
  the new shell's chat ID), `/move` and `/workspace`. 409 codes:
  `singlePane`, `otherTab`, `sameTab`, `zoomedTab`, `sameWorkspace`,
  `working` (works or state unknown), `needsYou`, `holdsServer`; a swap
  with itself is 400. `/workspace` answers 200 with the chat ID and the
  pane before and after, and `sourceClosed`. The page reads the layout again
  on `layout.changed`.
- `POST /:chat/effort` (`low` to `xhigh`; `max` is 400) sets the session's
  effort only: 409 as a command, or `effortNotConfirmed`.
- `GET /:chat/dialog` (R69) gives the dialog of a chat that waits for the
  owner, else null; `POST` with `{ id, n }` is 204 or 409 `dialogChanged`
  with nothing sent. `dialog answered` logs the ID and number only.
- `POST /:chat/model` restarts an idle Claude chat by resume: 200 with the
  chat (same ID), or 502 `failed` with the session when no new chat
  resumed it; 409 `launchArgsUnknown`, `skipsPermissions`,
  `folderChanged`, `sameModel` or as an effort change. While a restart
  runs every POST to that chat is 409 `restarting`, and a restart during
  another POST is 409 `working` (`restartGate`).
- `POST /api/chats` (`StartChatRequest`): 201 with pane, chat and state,
  or 200 with the first answer for a known `createId`. A folder outside
  the chat root is 409 `folderNotAllowed`, a name in use 409 `nameTaken`,
  and a `createId` whose start runs or failed 409 `duplicateCreate`. A project place
  (NCC-129) is 404 for a slug not in the brain's list or with no code
  folder, 500 when the list does not read. `POST /:chat/fork` answers the
  same; a Codex chat or a shell is 409 `noSession`, a body with a session
  or a flag 400.
- Side questions (`sides.ts`): `POST /:chat/side` is 202 with the ID; 409
  `noSession`, or `sideBusy` while one of the chat's own or three in all
  answer. The page polls `GET /:chat/side/:side` for the whole answer so
  far, as a held stream took the browser's last HTTP/1.1 connection.
  `POST /:chat/side/:side/stop` (`{}`, at most 4 KiB) is 204, also for an
  answer that ended.

## Workspaces (`workspaceEdits.test.ts`)

- `GET /:workspace/layout` (`app.test.ts`);
  `POST /:workspace/layout/ratio` is 204, or 404 for a tab of another
  workspace or a path with no split.
- Renames (R41, R42) of a workspace or a chat: 204, 400 for a name the
  contract refuses. `POST /order` with a repeat is 400; one that leaves
  out or adds a workspace is 409 `workspace-not-ready` `orderStale`.
- `POST /api/workspaces` makes a workspace with one shell: 201, named
  "untitled" when the body has no name.
- `POST /:workspace/close` (`{ confirm, panes }`): 204, or 409
  `workspace-not-ready` with `working`, `needsYou`, `panesChanged`,
  `holdsServer` or `group`.

## Other areas

- `/api/push` (d-118, `push.test.ts`): a subscription endpoint off the
  known push services is 400; the endpoint is kept as `new URL()` writes
  it, the form the host check read. `POST /seen` marks a page visible for
  30 s.
- `/api/artifacts` (R26, R27, `artifacts.test.ts`): a list reads the
  session files first. `madeIn` is null when the workspace list lacks the
  chat or herdr does not answer. An add of a known link is 200 with its
  entry. The add body may be as large as a link and a longest title at 6
  bytes a character, so a link the contract takes is never too large.
- `/api/inbox` (R20, `inbox.test.ts`): snooze, done and dismiss of a brain
  item or a chat item with no known turn end are 409 `inbox-read-only`.
- `/api/files` (`files.test.ts`): an unknown, untracked or unreadable file
  is the same 404; binary is 415, over `maxFileText` 413; a log keeps the
  root and errno code only. `GET /raw` serves only an indexed PNG, JPEG,
  GIF or WebP whose extension and first bytes agree, with nosniff, a
  sandbox CSP and a private cache, and no path in a body or a log.
- `/api/projects` (f-008, `projects.test.ts`): a slug or idea ID that the
  contract refuses or that names nothing is 404. A part not read is named
  in `unread`, still 200. A drift run that did not run is `failed` with
  its code in the log at warn. `GET /:slug/chats` gives the chats tagged
  `project=<slug>` (R7, d-120); herdr's fault there is 503 or 502 through
  `agentErrorJson`. `PUT /:slug/ideas/:id/state` (Park or Reopen, R17)
  is 200 with the idea's row, 409 `project-not-ready` `notParked`, 503
  `brain-busy`, and 500 with the code in the log only, never the title or
  the path; another owner's login is 403 before any write.
- `queue.ts`: `GET /api/projects/:slug/queue` gives the Queue
  (`QueueResponse`); 404 for no project, 500 for a fault of the project
  record or its PRs. A Linear or owners fault is still 200 and logs
  `queue linear failed` or `queue owners failed` with its code only
  (`queue.test.ts`).
- `qa.ts` (`qa.test.ts`): `GET /:slug/qa` lists the items and
  `GET /:slug/qa/:issue` gives one item's page; a key the contract does
  not take or an issue not listed is 404. 503 `linear-unavailable` (also with no key),
  502 `linear-bad-reply`, 500 for a key file fault. The log line holds
  the reason and code only, never the Linear API key, a title or text.
- `architecture.ts` (`architecture.test.ts`): a regenerate is 202
  `running`, or 409 `architecture-busy` while another scope runs; a scope
  that is not `@system` or a repository of that `project.yaml` is 404.
- Increment four (`projects.test.ts`): `GET /-/slug?name=` gives the slug
  of a name and whether it is free (`-` is not a slug, so no project has
  the path); `POST /` (name, purpose, icon) makes a project: 201 with its
  card, 400 for a name that gives no slug, 409 `project-not-ready`
  `slugTaken` for a folder that is there, 503 `brain-busy` while git runs
  in the brain. The name and purpose never go into a log or an `ErrorBody`.
