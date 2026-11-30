# Projects blocks

Props-only blocks that only the Projects page draws. Make one with
`pnpm new block <Name> --page projects`; a block a second page needs
moves to `web/src/blocks/`.

- `ProjectCardView` is the library `Card` with `ProjectTile` as its media
  and the ⋯ menu in the tile's top end corner. Its menu says Pin to top,
  or Unpin on a pinned card, and Edit details, which does nothing
  (increment four, d-133). With `onOpen` a click on the card opens its
  project's page; the ⋯ button lifts over the card's button.
- `ProjectTile` draws the project's library icon when its `icon` names one
  in the tile's list, else the first letter of its name in capitals; its
  `picture` size is the 64 px square of a project's page, and
  `pictureSmall` the 56 px one (`thumbnail.xs`) that `ProjectHeader`
  draws on a tablet narrower than `shell.detailWide` (T01) and the phone
  (M01). Its `projectIcons` map satisfies the contract's `ProjectIconName`, so the
  two lists cannot drift.
- `NewProjectForm` is New project's form: the library `Dialog` on the
  desktop, else `BackRow` (Projects, Create project) over the fields.
  `NewProjectFields` holds Name with its folder line (an error when the
  folder is not free), the tile with Choose picture and its icon grid,
  and Description.
- `ProjectHeader` is a project page's head: `BackRow` with Quick chat at its
  end, then the picture beside the name and purpose.
- `QuickChat` is Quick chat's composer: the library `Dialog` and `Composer`
  on every size, as no frame draws it.
- `OverviewPanels` is the Overview's Inbox and Queue panels: `PageHeader`
  at its pane size over a `Panel` of `GroupHeader` groups ("Needs you" and
  "In progress" open, "To review" closed), with compact `ListRow` rows and
  a `StatusPill` for each PR. Two columns of one height on the desktop
  and on a tablet as wide as `shell.detailWide` (T01b, `useWideCards`),
  one on a tablet in portrait or a phone. Each Inbox row's `KindTile` takes its kind's
  word (`words.kinds`) as its `title`, so assistive tech names the kind.
  A live Inbox row (with its `id`) opens its item through `onInboxOpen`;
  the page goes to `/inbox?item=<id>`, with no chevron, as the frames draw
  none (NCC-208).
  `ProjectDetail` passes the block as the Overview tab's `content`, so the
  tab's `aria-controls` panel holds it.
- `IdeasList` is the Ideas tab as D08, T08 and M08 draw it: `PageHeader`
  with the count, `DataTableToolbar` (search over the title, summary,
  tags, kind and state words, and a chip per tag with its count, the most
  first) and the library `DataTable` in a `Panel variant="section"`: Idea
  (the title over the summary, cut to one line by `IdeaSummary`, whose
  tooltip the row's button owns, so a press on it opens the idea), Tags, Kind, State (a
  `StatusPill`) and Updated ("Today", "23 Nov"), with the Figma shares
  (`ideaRows.ts`), the sort on the heads (Updated newest first, the
  server's order), phone cards and the pager (10, 25 or 50 rows). Tags
  and Kind are not on a tablet. The page keeps the search, chips, sort and
  page as `ui.ideasView` (`view`, `onViewChange`), so Back to Ideas
  returns to them; a search, a chip or a sort goes back to page 1. The
  table's status line says when no idea matches. A row opens its idea.
  New idea shows off in the heading, its reason (NCC-215) in a tooltip on
  a focusable wrapper.
  `IdeaView` is an idea's page: `BackRow` (Back to Ideas), the title as an
  `h2`, and the record's text with `MarkdownText`, less its first `# `
  heading; with `onChat` it shows Chat about this idea (secondary, off
  while `chat.busy`) over a `role="status"` line for a miss. Each takes
  only the words it draws. The idea page's frames (D09 and its tablet and
  phone frames) are a later issue's.
- `RepositoriesList` is the Repositories tab: a `RepositoryCard` per
  repository (d-135), each after the first under a `border.default` rule 32 under
  the card before and 24 over its head (the frames have 28 and 28, no
  token; on the phone 20 under the card, as M02, and the first card 20
  under the tabs). `RepositoryHead` draws the name (`title`, an h2),
  the visibility as `Badge variant="pill" tone="idle"`, the role
  (`small`, muted) and Architecture and View on GitHub ("GitHub" on the
  phone), secondary, md on the desktop and lg elsewhere; View on GitHub is
  the `button` recipe on an `<a>` that opens a new tab, and is left out off
  GitHub. Under it the library `KpiTile`s of `repositoryStats.ts` sit in a
  `Grid` 12 apart: five on the desktop and on a wide tablet, four on a
  tablet in portrait, two by two on the phone (no CI run time there). A
  tablet list as wide as `shell.detailWide` (an iPad in landscape, T02b)
  is wide (`useWideCards`, by width, not orientation, read in render
  through `useSyncExternalStore`, so the first paint draws the right row,
  NCC-219). A repository off GitHub has
  no tiles, only its worktree count. `RepositoryPanels` draws the three
  panels under the tiles (three columns 20 apart on the desktop; on a
  wide tablet Open PRs beside CI jobs and Context drift across both; one
  column on a tablet in portrait or a phone), each a `RepositoryPanel`: `PageHeader` at its pane
  size with the count over a `Panel`, as `OverviewPanels` does.
  `RepositoryPullsPanel` lists the open PRs as compact `ListRow`s ("#535"
  and a `StatusPill` toned by `repositoryPullTones` in `pullTones.ts`:
  Passing green (`done`), Failing `danger`, Draft `idle`); a live row
  (with its `url`) opens the PR in a new tab through `onLinkOpen`, with no
  chevron, as the frames draw none (NCC-208). Over 10 PRs the library `Pager` shows 10 at a
  time (NCC-205; the frames draw 2 and no pager). Each stat tile fills its
  grid cell, so a two-line caption makes its whole row taller. `RepositoryJobsPanel` is the library
  `HorizontalBarChart` of the slowest jobs with the line of the others (and
  a run's minutes where no CI run time tile shows: a tablet in portrait or
  the phone).
  `RepositoryDriftPanel` has Run check (off while `busy`), the check's
  line and a row per rule (compact on the desktop, default elsewhere; its
  paths in mono (`monoSm` on the desktop as D02 has them, `mono` 12/16 on a tablet as T02), a line breaking after a "/" inside a path, the count (`mono`, 12 on every frame) and a 24 px chevron centred on the row, which
  opens nothing yet; on the phone no paths, the count under the title and
  the chevron alone at the end). On the desktop and a tablet the drift line
  sits 8 over the rows, the rows 2 apart, and the CI jobs line 10 under the
  bars, as D02 and T02 draw them (`RepositoryPanel`'s `gap`); the phone
  keeps 4 and 0.
- `QaList` is the QA tab: an h3 and a list for each group with items
  (Before merge, then After merge) of compact `ListRow` rows (issue ID and
  `<repository>#<pr>` in the meta, the status and worktree at the end, or
  after the meta on the phone). The frames' tables, search, chips and pager
  are later PRs'.
- `QaItemView` is a QA item's page: `BackRow`, the title as an `h2`, the
  steps (or No steps yet) and the threads, each text with `MarkdownText`. The frames' panels are later PRs'.
- `ArchitectureView` is the Architecture tab: single-choice `FilterChips`
  ("Diagram scope") over the scope's `ArchitectureSection` (an h2 head,
  `PageHeader` at its pane size, over a `Panel` with no title, as D03,
  D04 and M03 draw it) with the library `ArchitectureDiagram`
  (`lib/architectureLayout.ts`), and a repository's Stack
  (`ArchitectureStack`: "Stack" with "From package.json" at the head's
  end over `Badge` groups) beside it on the desktop, under it on a
  tablet or phone. With `onRegenerate` the head's end holds the
  secondary Regenerate with its `RefreshIcon` (off while `running`), and a
  `role="status"` line shows a miss or the scope's last failed run. On
  the System scope `ArchitectureParts` stands where the Stack does: a
  section "Parts" with the count and a `ListRow` per part of the
  diagram (its name over its `where` line in mono, compact on the
  desktop). A part of a repository (`<repo>/<folder>`, `repo.<repo>`)
  has a chevron and opens that repository's scope; a part of no
  repository has none and opens nothing (NCC-221).
- `ContextDrift` is the Context drift panel (R9): `PageHeader` with the
  secondary Run check and its `RefreshIcon` (off while `busy`) over a
  `Panel` with the check's time and scope; `OverviewPanels` draws it under
  Inbox and Queue, across both columns on the desktop. It draws
  `DriftGroupRows`, with each text's backtick spans as plain text (NCC-189): a
  `ListRow` for each group (compact on the desktop, the default density
  on a tablet or phone, as the frames draw them) with its line in the
  meta and the count and a chevron at the end, whose press opens its
  findings as nested rows (`useState`). A group that loads is a loading
  row in a `SkeletonGroup`.
- `ChatsTable` is the Overview's Chats table (R7; D01, T01, T01b, M01): `PageHeader` with the "Tags come from herdr ncc-tags" line,
  a `DataTableToolbar` (search by title or workspace, chips of the chats' area
  tags) and a `DataTable` in a `section` `Panel`: Chat (`KindMark`, named
  by the agent, and title), Model (not on a tablet), Context (`ContextMeter`,
  amber from 75, d-100), Tags and a `StatusPill`, with the pager (10, 25 or
  50 rows; no picker on the phone). On the phone each chat is a card (model
  and meter, then the tags) with its pill as the row action, whose tap opens
  the chat. A tablet as wide as `shell.detailWide` takes the desktop's
  toolbar and columns. It keeps the search, chips and page in `useState`; a
  press on a row calls `onChatOpen`. A read that missed shows its line and no
  count. It spans both desktop columns.
- Each card carries `data-figma="project card · <name>"`, which the live
  tests read for the order.
