# Projects page

The Projects app's home (f-008, d-133): one card per brain project, the
pinned ones first; and a project's page (`/projects/<slug>`, R4). Its
frames are PNG references in `references/projects/` (D10, T10, T10b, M10
for the home, D01, T01, T01b, M01 for a project's page, D02, T02, T02b, M02
for its Repositories tab, D06, T06, T06b and M06 for its QA tab), read with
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
- Edit details (increment four, R8) opens the project details form pre-filled with the card's name, icon and purpose and saves via `PATCH /api/projects/:slug` without changing the slug or folders. A click on a card opens its project's page.
- New project (increment four, NCC-162) opens its form (`useNewProject.ts`, `blocks/NewProjectForm.tsx`): a dialog on the desktop, a full screen with no tab bar on a tablet or phone. Each name
  change reads `GET /api/projects/-/slug`; only the newest answer counts,
  and Create project waits for a free folder. A 201 opens the project's
  page and reads the list again; a miss keeps the form with one line. The
  create waits 120 s; with no answer the folder is read again, so a made
  project shows as taken, and a closed form drops its create's answer. On
  fixtures no read goes out and Create project does nothing.
  `app/ProjectsNewProject.test.tsx` checks it at 1440, 1024 and 390 px.
- A project's page is `ui.open` on the same state, so it shares the home's
  data and screen: the header and the tabs Overview, Repositories,
  Architecture, QA and Ideas (d-133). On the phone the tab row scrolls,
  and `ProjectDetail.tsx` scrolls the selected tab into view when the page
  opens and on each tab change (`app/ProjectTabScroll.test.tsx`, NCC-206). The Overview draws the Inbox and
  Queue panels (R5, R6) from `data.overview` (fixture rows, or the live
  page's from the server); with none it draws no panel. Its entry is
  `ProjectPage.tsx` on the route `projects_.$slug.tsx` (not nested in
  `/projects`); `loadProjectState.ts` reads it as the home's loader does,
  and a slug with no project is not found (`app/ProjectPageRoute.test.tsx`,
  from a card at 1440, 1024 and 390 px).
- Quick chat (R8) is `liveQuickChat.ts`, whose header has its rules, and
  works on the live project only (`app/ProjectQuickChat.test.tsx`, 1440,
  1024 and 390 px with the fakes: never a real chat).
- "Chat about this idea" runs the same start and send on a live idea's
  page with the prompt of `ideaChat.ts`, which names the record's `file`
  from the chat's start folder (`../../engine/projects/<slug>/<file>`, as
  the server's project shim does). Its busy state and line are
  `ui.ideaChat` on the idea's page, never the Quick chat dialog; pressed
  again after a miss it retries with the same IDs. The file goes only into
  the prompt, never into a URL, a log or an error
  (`app/ProjectIdeaChat.test.tsx`, 1440, 1024 and 390 px with the fakes).
- Park, or Reopen on a Parked idea (R17, NCC-200), sends
  `PUT /api/projects/:slug/ideas/:id/state` on a live idea's page, then
  the loader reads the idea again. Its busy state and its line ("Not
  parked — the server answered 503") are `ui.ideaPark`. On fixtures a
  press does nothing. `app/ProjectIdeaPark.test.tsx` checks it at 1440,
  1024 and 390 px with the fake.
- In development the home reads the live projects (`liveProjects.ts`) as
  the Artifacts home does (d-117): with no `?state=` and no `?source=`, and
  with `?source=live`; `?source=fixtures` shows the sample data, and a
  `?state=` its fixture state.
  - `GET /api/projects` fills the cards in the server's order: pinned
    first, then by name (R2). A miss shows no projects, never the sample
    ones, and one line ("Projects not read — the server answered 500").
  - Pin to top (Unpin on a pinned card) sends `PUT /api/projects/:slug/pin`
    and reads the list again, so the card moves (R3); the server keeps the
    pins across reloads and devices. A miss keeps the order and shows one
    line ("Not pinned — the server did not answer"). On fixtures a pin does
    nothing.
  - A project's page reads `GET /api/projects/:slug`. A 404 is not found;
    another miss shows the home with one line ("Project not read — the
    server answered 500").
  - The same read fills the Queue panel with the project's open PRs. The
    Inbox panel reads `GET /api/inbox` for the project's items that need
    the owner, and under "To review" its done chats (a chat item names its
    pane's tagged project). It reads again on each `inbox.changed` through
    `useInboxChanges`, with no timer: one read when the page opens from the
    home, two on a cold load (the loader and the feed's stream open), then
    one per change (`app/ProjectOverviewPanels.test.tsx`). On
    `projects.changed` the page runs its loader again, so new PRs show with
    no reload.
  - The Ideas tab (the D08, T08 and M08 table) and an idea's page (R10,
    R11; the page plain on every size) are in
    the address, `?tab=ideas` and `?idea=<id>`, so a reload and Back keep
    them. Only then does the loader read `GET /api/projects/:slug/ideas` or
    `.../ideas/:id`, and no chats; the Overview reads no ideas. An unknown
    idea is not found; a miss shows one line ("Ideas not read — the server
    answered 500"). Search, the tag chips, the head sort and the 10-row
    pager work on the rows read (`app/ProjectIdeasLive.test.tsx`, 1440,
    1024 and 390 px with the fake).
  - The same read fills the Context drift panel (R9) from
    `GET /api/projects/:slug/drift`. Run check's POST answers when the
    check ends (at most 60 s), so it waits 75 s; the server keeps no busy
    state, so `ProjectPage.tsx` keeps Run check off until the answer. A miss
    shows one line and keeps the last check (`app/ProjectDrift.test.tsx`). The live
    panel shows the findings as the folder layout's group (D01, d-135;
    `driftGroups.ts`): its line, its count and a chevron that opens them.
    Before it, each GitHub repository's group loads, then `useRepositoryDrift.ts`
    reads its last `agents-md` check and puts it in place; Run check also posts
    each repository's check, and a miss shows in its group
    (`app/ProjectDriftGroups.test.tsx`).
  - The Chats panel (R7) reads `GET /api/projects/:slug/chats` with the
    page, and again on each open of the feed's stream and each burst of
    `workspaces.changed`, only while the merged `ui.tab` is Overview, one
    read at a time (`useWorkspacesChanges`). A `chat.status` changes only
    that chat's pill, with no read (`useChatStatus`); `inbox.changed` reads
    no chats (`app/ProjectChatsPanel.test.tsx`). Known limit, tracked
    in NCC-139: a tag change shows only after a page open. Search, the area chips and the 10-row pager
    work on the rows read; a read that missed shows no count
    (`app/ProjectChatsTable.test.tsx`). Each row also keeps the chat's
    model as `lib/modelLabel.ts` writes it and its context used in
    percent, none where herdr gives none (`liveProjectChats.test.ts`).
  - The Repositories tab is `?tab=repositories`; only then does the loader
    read `GET /api/projects/:slug/repositories`: one card per repository
    (d-135) with its head (name, visibility, role, Architecture, View on
    GitHub), its stat tiles and the line of each part not read. A miss
    shows one line ("Repositories not read — the server answered 500").
    For each GitHub repository the same read gives its kept CI numbers
    (`GET .../repositories/:repo/ci`, R4) and its last drift check
    (`GET .../repositories/:repo/drift`, R7): CI pass rate (green of
    finished runs, with "as of" the read's age when older than 10 minutes),
    PR merge time (median and p90 hours), CI run time (on the desktop and an iPad in landscape), Open
    PRs and Drift findings; "Reading CI" while the first read runs, "CI not
    read" for a miss or no numbers, "Not read" for a drift or PR count not
    read. Under the tiles are its Open PRs (the project read's open PRs of
    that repository, R6), CI jobs (the slowest six of `jobs` and a line for
    the others, `repositoryPanels.ts`) and Context drift (the last check's
    findings grouped by rule). Its Run check posts
    `.../repositories/:repo/drift`, which answers when the check ends (75 s
    wait); `ProjectPage.tsx` keeps it off until the answer, also across a
    loader refresh, and a miss shows one line and keeps the last check.
    Architecture opens `?tab=architecture&scope=<repository>`. On
    `projects.changed`, and when the feed's stream opens again, the loader
    reads them again (`app/ProjectRepositoriesLive.test.tsx`, 1440, 1024
    and 390 px with the fake).
  - The QA tab is `?tab=qa`; only then does the
    loader read `GET /api/projects/:slug/qa`, and no chats: the items that
    wait for the owner's check in two tables (cards on the phone), Before
    merge and After merge (`blocks/QaList.tsx`): each item's title, issue
    ID or PR number, repository, status, worktree, comments and the age of
    the ask, from the read's time (`readAt`). Search QA, the repository
    chips, sort and a pager for each table work on the rows read. A miss shows one line ("QA items not read — the server
    answered 503" when the server has no Linear key)
    (`app/ProjectQaLive.test.tsx`, 1440, 1024 and 390 px with the fake).
  - A QA item's page (d-135; D07/T07/M07) is `?tab=qa&qa=<issue>`, read from
    `GET /api/projects/:slug/qa/:issue`, opened by clicking any QA row. Launch, Stop, Stop all,
    persistent review drafts (`PUT/DELETE /drafts/:draft`) and Submit review (`POST /review`) are live
    and refresh on `qa.changed`.
  - The Architecture tab (R9, R10, R14, R15) is
    `?tab=architecture`, and `?scope=` names the shown scope. Only then
    does the loader read `GET /api/projects/:slug/architecture` (System,
    then each repository, as chips) and `.../architecture/:scope` for the
    shown scope, the first one when `?scope=` names none the project has.
    It shows the scope's title, "No diagram yet" or the diagram
    (`ArchitectureView`) with its caption (view, commit and date), and a
    repository's Stack, or the System scope's Parts panel, whose row of a
    repository's part opens that scope (`app/ProjectArchitectureParts.test.tsx`). A miss shows one line ("Architecture not read — the
    server answered 500") (`app/ProjectArchitectureLive.test.tsx`, 1440,
    1024 and 390 px with the fake). Regenerate (R12) posts
    `.../architecture/:scope/regenerate`; the button is off and "Making the
    diagram" shows while the run goes. On `architecture.changed`, and when
    the feed's stream opens again, the loader reads again
    (`useArchitectureChanges`). A 409 shows its line with no report
    (`app/ProjectArchitectureRegenerate.test.tsx`).
  - report() gets only a miss the server answered, as `ProjectsMissError`
    with its step, kind and status, never a name.
- Tests: the home's route test is `app/ProjectsHome.test.tsx` (every menu
  closed at 1512, 744 and 390 px, on `?source=fixtures`); run it after a
  change to `home.ts`, the loader or a screen. The rail, the tab bar and
  the More drawer open `/projects` through `lib/navRoutes.ts` (R1,
  `app/ProjectsRoute.test.tsx`). `app/ProjectsLive.test.tsx` covers the
  live home (R2, R3, the misses) with the fake `lib/fakeProjectsServer.ts`.

## Folders

- [screens/AGENTS.md](screens/AGENTS.md): read before you change a screen
  or its stories.
- [blocks/AGENTS.md](blocks/AGENTS.md): read before you add or change a
  block of this page.
- [states/AGENTS.md](states/AGENTS.md): read before you add a state or
  change the screen map.
