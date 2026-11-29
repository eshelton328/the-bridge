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
  `picture` size is the 64 px square of a project's page.
- `ProjectHeader` is a project page's head: `BackRow` with Quick chat at its
  end, then the picture beside the name and purpose.
- `QuickChat` is Quick chat's composer: the library `Dialog` and `Composer`
  on every size, as no frame draws it.
- `OverviewPanels` is the Overview's Inbox and Queue panels: `PageHeader`
  at its pane size over a `Panel` of `GroupHeader` groups ("Needs you" and
  "In progress" open, "To review" closed), with compact `ListRow` rows and
  a `StatusPill` for each PR. Two columns of one height on the desktop,
  one on a tablet or phone. Each Inbox row's `KindTile` takes its kind's
  word (`words.kinds`) as its `title`, so assistive tech names the kind.
  `ProjectDetail` passes the block as the Overview tab's `content`, so the
  tab's `aria-controls` panel holds it.
- `IdeasList` is the Ideas tab: a `SearchField` (title, tags, kind and
  state words) and a `SelectField` sort (Updated, the server's order, or
  Idea, Kind or State) over compact `ListRow` rows (kind, state and tags in
  the meta, the age at the end), with the library `Pager` (10, 25 or 50
  rows). The page keeps the search, sort and page as `ui.ideasView`
  (`view`, `onViewChange`), so Back to Ideas returns to them; a search or
  a sort goes back to page 1. A `role="status"` line, always in the
  page, says when no idea matches, so a screen reader hears it. A row opens its idea.
  `IdeaView` is an idea's page (d-135, D09, T09b, T09, M09): `IdeaHeader`
  (`BackRow` Back to Ideas, the title as an `h2`, then the state's
  `StatusPill`, the `TagsLine` and the kind with its source, on its own
  line on the phone), and the record's text with `MarkdownText` in a
  `Panel`, less its first `# ` heading. One grid with named areas lays it
  out: the text beside the action card, the questions and the links on the
  desktop and an iPad in landscape (`_landscape`), one column from the
  action card on an iPad in portrait and the phone; the loader takes its "## Open questions" list out of the text
  (`../ideaBody.ts`; a section with more than a list stays in it) and
  `IdeaQuestions` draws it. `IdeaActions` is the action
  card (d-135, D09): Chat about this idea (primary, across the card, off
  while `chat.busy`; a press does nothing without `onChat`, as on
  fixtures), then Make a feature and Park, off with a line that names
  their issues (NCC-199, NCC-200), over a `role="status"` line for a
  miss. A control the app cannot run yet is off with its reason and issue
  on the page, never a button that does nothing (brain fadac23).
  `IdeaQuestions` is a `Panel` with the list's items and their count.
  `IdeaLinks` is the Links `Panel`: a compact `ListRow` for each linked
  record with its kind's 16 px icon; an idea's row opens its page. A
  decision's or a feature's row is no button and has no chevron, and its
  meta line says the app has no page for it yet (NCC-201). Each takes only the words it draws. The frames' table (D08, T08,
  T08b, M08) is a later issue's.
- `RepositoriesList` is the Repositories tab: compact `ListRow` rows (role,
  visibility and release in the meta, the counts at the end, or after the
  meta on the phone, each part not read named), then the CI numbers or
  their line. The frames' sections and
  tiles are later PRs'.
- `QaList` is the QA tab: an h3 and a list for each group with items
  (Before merge, then After merge) of compact `ListRow` rows (issue ID and
  `<repository>#<pr>` in the meta, the status and worktree at the end, or
  after the meta on the phone). The frames' tables, search, chips and pager
  are later PRs'.
- `ArchitectureView` is the Architecture tab: single-choice `FilterChips`
  ("Diagram scope") over a `Panel` with the scope's title and the
  library `ArchitectureDiagram` (`lib/architectureLayout.ts`), and a Stack
  `Panel` of `Badge` groups beside it on the desktop, under it on a
  tablet or phone. Regenerate and the Parts panel are part two's next PR.
- `ContextDrift` is the Context drift panel (R9): `PageHeader` with the
  secondary Run check and its `RefreshIcon` (off while `busy`) over a
  `Panel` with the check's time and scope and a compact `ListRow` for each
  finding, its backtick spans shown as plain text (`plainFinding`, NCC-189); `OverviewPanels` draws it under Inbox and Queue, across both
  columns on the desktop.
- `ChatsPanel` is the Overview's Chats panel (R7): a `SearchField` (title
  or workspace) and `FilterChips` of the chats' area tags over compact
  `ListRow` rows (title, workspace and tags, a `StatusPill` toned as the
  Workspaces sidebar does) in a `Panel`, with the library `Pager` (10, 25
  or 50 rows; no picker on the phone). It keeps the search, chips and page
  in `useState`; a press calls `onChatOpen`. A read that missed shows its
  line and no count. It spans both desktop columns.
- Each card carries `data-figma="project card · <name>"`, which the live
  tests read for the order.
