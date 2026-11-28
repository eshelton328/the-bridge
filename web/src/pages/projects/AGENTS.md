# Projects page

The Projects app's home (f-008 increment one, d-133): one card per brain
project, the pinned ones first; and a project's page (`/projects/<slug>`,
R4). Its frames are PNG references in `references/projects/` (D10, T10,
T10b, M10 for the home, D01, T01, T01b, M01 for a project's Overview, D06,
T06, T06b, M06 for its QA tab), read with
[../AGENTS.md](../AGENTS.md) and `references/AGENTS.md`.

## Rules

- `ProjectsPage.tsx` keeps what the owner changes (the open ⋯ menu, the
  More drawer) in `useState`, for the shown `?state=` only.
- Never change `AppRail`, `AppTabBar`, `MoreDrawer` or another shared
  block from this page. Write the difference in the frame's
  `references/projects/<frame>/deviations.md`.
- A part or value the library cannot draw is a row in `LIBRARY_GAPS.md`;
  use the part under "Used now" and list the difference in the frame's
  `deviations.md`.
- New project and Edit details show as the frames draw them and do
  nothing: both are increment four (d-133). A click on a card opens its
  project's page.
- A project's page is `ui.open` on the same state, so it shares the
  home's data and screen. It shows the header and the tabs Overview,
  Repositories and Architecture (increment two), QA (increment three) and Ideas (d-133). The Overview draws the Inbox and Queue
  panels (R5, R6) from `data.overview`: the overview states' rows, or
  the live page's from the server; with none it draws no panel.
  `ProjectPage.tsx` is its
  entry, on the route `projects_.$slug.tsx` (not nested in `/projects`);
  `loadProjectState.ts` reads it as the home's loader does, and a slug with
  no project is not found. `app/ProjectPageRoute.test.tsx` opens it from a
  card at 1440, 1024 and 390 px.
- Quick chat (R8) is `liveQuickChat.ts`, whose header has its rules, and
  works on the live project only. `app/ProjectQuickChat.test.tsx` checks
  it at 1440, 1024 and 390 px with the fakes: never a real chat.
- "Chat about this idea" (NCC-132 AC2) runs the same start and send on a
  live idea's page, with the prompt of `ideaChat.ts`: it names the
  record's `file` from the chat's start folder
  (`../../engine/projects/<slug>/<file>`, as the server's project shim
  does). Its busy state and its line are `ui.ideaChat`, on the idea's
  page, never the Quick chat dialog; pressed again after a miss it
  retries with the same IDs. The file goes only into the prompt, never
  into a URL, a log or an error. `app/ProjectIdeaChat.test.tsx` checks it
  at 1440, 1024 and 390 px with the fakes.
- In development the home reads the live projects (`liveProjects.ts`), as
  the Artifacts home does (d-117): with no `?state=` and no `?source=`, and
  with `?source=live`; `?source=fixtures` shows the sample data, and a
  `?state=` its fixture state.
  - `GET /api/projects` fills the cards in the server's order: the pinned
    ones first, then by name (R2). A list that misses shows no projects,
    never the sample ones, and one line ("Projects not read — the server
    answered 500").
  - Pin to top (Unpin on a pinned card) sends `PUT /api/projects/:slug/pin`
    and then reads the list again, so the card moves (R3). The server keeps
    the pins, so they stay after a reload and on each device. A pin that
    misses keeps the order and shows one line ("Not pinned — the server did
    not answer"). On fixtures a pin does nothing.
  - A project's page reads `GET /api/projects/:slug` and shows that
    project. A 404 is not found; another miss shows the home with one line
    ("Project not read — the server answered 500").
  - The same read fills the Queue panel with the project's open PRs, and
    the Inbox panel reads `GET /api/inbox` for the project's items that
    need the owner, and under "To review" its done chats (a chat item names
    its pane's tagged project). The page reads it again on
    each `inbox.changed` through `useInboxChanges` (no timer, NCC-138):
    one read when the page opens from the home, two on a cold load (the
    loader and the feed's stream open), then one per change
    (`app/ProjectOverviewPanels.test.tsx`). The server gives its kept PRs
    at once and runs gh behind the read; on `projects.changed` the page
    runs its loader again, so new PRs show with no reload (NCC-156).
  - The Ideas tab and an idea's page (R10, R11; NCC-132's live slice, plain
    on every size) are in the address: `?tab=ideas` and `?idea=<id>`, so a
    reload and Back keep them. Only then does the loader read
    `GET /api/projects/:slug/ideas`, or `.../ideas/:id` for an idea, and no
    chats; the Overview reads no ideas. An idea the server does not know is
    not found; a list or an idea that misses shows one line ("Ideas not
    read — the server answered 500"). The search, the sort and the 10-row
    pager work on the rows read. `app/ProjectIdeasLive.test.tsx` checks it
    at 1440, 1024 and 390 px with the fake.
  - The same read fills the Context drift panel (R9) from
    `GET /api/projects/:slug/drift`. Run check's POST answers when the check
    ends (at most 60 s), so it waits 75 s; the server keeps no busy state, so
    `ProjectPage.tsx` keeps Run check off until the answer. A miss shows one
    line and keeps the last check (`app/ProjectDrift.test.tsx`).
  - The Chats panel (R7) reads `GET /api/projects/:slug/chats` with the
    page, and again on each open of the feed's stream and each burst of
    `workspaces.changed`, only while the merged `ui.tab` is Overview, one
    read at a time (`useWorkspacesChanges`, NCC-149). A `chat.status`
    changes only that chat's pill, with no read (`useChatStatus`);
    `inbox.changed` reads no chats (`app/ProjectChatsPanel.test.tsx`). A tag
    change shows after a page open until NCC-139.
    The search, the area chips and the 10-row pager work on the rows read
    (`app/ProjectChatsTable.test.tsx`); a read that missed shows no count.
  - The Repositories tab (increment two) is `?tab=repositories`. Only
    then does the loader read `GET /api/projects/:slug/repositories`: one
    card per repository (d-135), its head (name, visibility, role,
    Architecture and View on GitHub) and its stat tiles, and the line of
    each part not read. A miss shows one line ("Repositories not read —
    the server answered 500"). For each GitHub repository the same read
    gives its kept CI numbers (`GET .../repositories/:repo/ci`, R4) and its
    last drift check (`GET .../repositories/:repo/drift`, R7): CI pass
    rate (green of finished runs, with "as of" the read's age when it is
    older than 10 minutes), PR merge time (median and p90 hours), CI run
    time (desktop only), Open PRs and Drift findings; "Reading CI" while
    the first read runs, "CI not read" for a miss or no numbers, "Not
    read" for a drift or PR count not read. Architecture opens
    `?tab=architecture&scope=<repository>`. On `projects.changed`, and
    when the feed's stream opens again, the loader reads them again.
    `app/ProjectRepositoriesLive.test.tsx` checks it at 1440, 1024 and
    390 px with the fake.
  - The QA tab (increment three; NCC-155, built to frames D06, T06, T06b
    and M06 in NCC-187) is `?tab=qa`. Only then does the loader read
    `GET /api/projects/:slug/qa`, and no chats: the items that wait for the
    owner's check in two groups, Before merge and After merge, each with its
    title, PR number or issue ID, repository, status, worktree, comments and
    the age of the ask from the read's time (`readAt`). A miss shows
    one line ("QA items not read — the server answered 503" when the server
    has no Linear key). `app/ProjectQaLive.test.tsx` checks it at 1440,
    1024 and 390 px with the fake.
  - The Architecture tab (increment two, R9, R10, R14, R15; part one,
    plain on every size) is `?tab=architecture`, and `?scope=` names the
    shown scope. Only then does the loader read
    `GET /api/projects/:slug/architecture` (System, then each repository,
    as chips) and `.../architecture/:scope` for the shown scope, the first
    one when `?scope=` names none the project has. It shows the scope's
    title, "No diagram yet" or the drawn diagram (`ArchitectureView`) with
    its caption (view, commit and date), and a repository's Stack. A miss
    shows one line ("Architecture not read — the server answered 500").
    Regenerate and the live refresh are part two's next PRs. `app/ProjectArchitectureLive.test.tsx` checks
    it at 1440, 1024 and 390 px with the fake.
  - report() gets only a miss the server answered, as `ProjectsMissError`
    with its step, kind and status, never a name.
- The home's route test is `app/ProjectsHome.test.tsx` (every menu closed
  at 1512, 744 and 390 px, on `?source=fixtures`). Run it after a change
  to `home.ts`, the loader or a screen.
- The rail, the tab bar and the More drawer open `/projects` through
  `lib/navRoutes.ts` (R1); `app/ProjectsRoute.test.tsx` taps each one.
- `app/ProjectsLive.test.tsx` covers the live home (R2, R3, the misses)
  with the fake `lib/fakeProjectsServer.ts`.

## Folders

- [screens/AGENTS.md](screens/AGENTS.md): read before you change a screen
  or its stories.
- [blocks/AGENTS.md](blocks/AGENTS.md): read before you add or change a
  block of this page.
- [states/AGENTS.md](states/AGENTS.md): read before you add a state or
  change the screen map.
