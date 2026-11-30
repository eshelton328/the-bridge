# T01b deviations

What differs from the frame after round 1 of the fidelity loop
(`pnpm fidelity projects T01b`, 2026-11-27, against the installed library
1.0.0-beta.135), each with its reason. The library gaps are in
`web/src/pages/projects/LIBRARY_GAPS.md`.

Since d-135 the reference is Figma node 178:2 of page "Project overview" (73:2), in place of the canvas render; a new blind review took the record with this list.

## Checks

- PNG reference: text, position and icons are not run.
- Rules: pass.
- Review: a blind `fidelity-reviewer` record with no P1 or P2 finding,
  sealed in `review.json`.

## Deviations

- **Chats.** Page 1 of the Chats table shows the frame's ten chats word
  for word, with their model, context, tags and status. The frame draws no
  page 2, so its eight chats are sample data that keep the frame's area
  counts (bridge 12, library 3, toolkit 1, harness 2). The area chips are in
  tag name order (bridge, harness, library, toolkit), where the frame has
  bridge, library, toolkit, harness: the page sorts the chips by name.
- **Table controls.** The pager's buttons and its Rows picker are 28 high
  and the search field 32, where the frame has 36 and 35: at 1133 px the
  table takes `DataTable`'s desktop layout to keep the Model column, and
  that layout sets the control size with the columns (`LIBRARY_GAPS.md`,
  Table layout by width).
- **Table columns.** The Model, Context and Tags columns start 4 to 9 px
  left of the frame's: the columns take one set of shares of the table's
  width (Chat 40, Model 11, Context 14 per cent) on the desktop and at
  1133 px, and D01's Context and Tags columns sit where its frame draws
  them.
- **Table rows.** The Chats rows are 39 px apart where the frame's are 38,
  so the ten rows are about 10 px taller: the library's desktop
  `DataTable` row takes its height from its cell padding and has no
  38 px size (`LIBRARY_GAPS.md`, Table row 38).
- **Panel gap.** Context drift and Chats each start 24 under the panel
  above, where the frame has 28, which no spacing token has
  (`LIBRARY_GAPS.md`, Spacing 28 and 36).
- **Context drift.** The panel groups the findings as the frame does
  (d-135): a row for each GitHub repository, with its `agents-md`
  check's kinds counted ("13 too long · 2 old links · 2 not needed"), its
  count and a chevron that opens its findings, then the folder layout's
  row from `ncc check`. The line over the rows says when the check ran
  ("Checked 12m ago. AGENTS.md length, links and folder layout."), where
  the frame has a clock time. The heading is `PageHeader` at its pane
  size, as Inbox and Queue are.
- **Drift counts.** A group row's count ("17 findings") is `monoSm`
  (13 px), so it is about 7 px narrower than the frame's: the count style
  is `DriftGroupRows`'s on every size.
- **Drift rows.** The group rows are 62 px apart where the frame's are
  64, so the panel is shorter: the library's default `ListRow` with a
  title and a meta line is 62 high (`LIBRARY_GAPS.md`, List row 64 on
  touch).
- **Queue.** "In progress" lists the open PRs with their pills, and no
  priority mark or owner chat on a row ("the-bridge#535" without
  "· bridge-workbench"): both come from Linear, which is out of scope.
  There is no "Up next" group, so the Queue counts its open PRs: 3 where
  the frame says 8, and "In progress" 3 where the frame says 4 over three
  rows.
- **To review.** The group shows as the frame draws it, closed with 17. On
  the live page it is empty until backend-coord decides how a chat's
  Inbox item names its project.
- **Panel headings.** "Inbox", "Queue" and "Chats" are `PageHeader` at its pane
  size (15 px, the count in mono), where the frame has an 18/24 heading
  and a 13 px count: no text style is 18 px (`LIBRARY_GAPS.md`).
- **Tabs.** The tab row shows Overview, Repositories, Architecture, QA and
  Ideas, where the frame shows Overview, Repositories, Architecture and QA:
  only the tabs of shipped increments show (d-133). Repositories and
  Architecture are increment two's live slices, QA increment three's and
  Ideas increment one's, so Ideas comes after QA.
- **Row height.** The Inbox rows are 56 px apart where the frame's are
  58, so the Inbox panel is 6 px shorter and the closed "To review" row
  ends higher: the library's compact `ListRow` with a kind tile is 56 high
  (`LIBRARY_GAPS.md`, Compact list row 58).
- **Quick chat** shows as the frame draws it; no frame draws its
  composer, so it is the library Dialog on every size, and in a state
  it opens nothing.
- **Owner's name.** NCC-1701's purpose starts "The owner's personal
  workspace", where the frame has the owner's name: the secret scan's
  personal-term rule keeps the name out of `web/`, so the purpose breaks
  its lines at other words. The live page shows the brain's own words.
- **Top.** The back row with Quick chat, the picture, the name and the
  purpose sit 4 px higher than the frame's: the page starts 24 down, where
  the frame has 28, which no spacing token has. The tabs are where the
  frame draws them.
- **Tab bar.** At 1133 px the iPad in landscape is narrower than the
  desktop layout's 1232 (`lib/viewport.ts`), so it draws the tablet
  layout, as T10b does. The tab bar is the app's shared one in the default
  order (d-105): Home, Inbox, Workspaces, Projects, Artifacts and More.
  The frame draws Inbox, Workspaces, Projects and More.
