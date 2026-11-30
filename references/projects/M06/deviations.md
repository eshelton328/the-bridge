# M06 deviations

What differs from the frame (`pnpm fidelity projects M06`, 2026-11-29, against the installed library
1.0.0-beta.142), each with its reason. The library gaps are in
`web/src/pages/projects/LIBRARY_GAPS.md`.

## Checks

- PNG reference: text, position and icons are not run.
- Rules: pass, with the exception in `exceptions.json`.
- Review: a blind `fidelity-reviewer` record with no P1 or P2 finding,
  sealed in `review.json`.

## Deviations

- **Row order.** The rows are in Asked order, newest first (f-008 increment three, R5): 40 min, 2 h, 5 h and 1 d ago before merge. The frame lists them 2 h, 1 d, 40 min and 5 h ago, though its Asked head has the sort mark.
- **Section headings.** "Before merge" and "After merge" are `PageHeader` at its pane size (15 px, the count in mono), where the frame has an 18/24 heading and a 13 px count: no text style is 18 px (`LIBRARY_GAPS.md`, Section heading 18/24).
- **Issue IDs.** Before merge, the work's second line is the PR number, as the frame draws it; the issue IDs are in the state's data only.
- **Row buttons.** Launch, Stop and Stop all are off on every row: the server has no launch or stop route yet (NCC-202). The frame draws them on. A line under Before merge says why they are off and names NCC-202 (brain fadac23); no frame draws it, so the table sits lower by the line and one 16 px gap. Open on an After merge row works: it opens the served app in a new tab (R10). The library's disabled secondary button (Launch) draws its label in `fg.muted` at full strength, where the frame dims its off Launch on the CI failing row (`LIBRARY_GAPS.md`, Disabled secondary button). A play test checks that every Launch is disabled.
- **Stars.** The page's background stars move with the page height, and at this height two stars fall on the commas after "learning" and "agents" in the purpose, so they can look like semicolons. The purpose has commas only (`states/menuOpen.ts`), as M01 shows, and the M06 story's play test reads them.
- **Tab scroll.** The tab row scrolls the selected QA tab just into view, to the row's end, so the tabs sit about 8 px right of the frame's. The frame's row ends 17 px after QA because it has no Ideas tab after it.
- **Tabs.** The tab row shows Overview, Repositories, Architecture, QA and Ideas, where the frame has no Ideas tab: Ideas is a shipped tab of the page (d-133), after QA.
- **Quick chat** shows as the frame draws it; no frame draws its
  composer, so it is the library Dialog on every size, and in a state
  it opens nothing.
- **Owner's name.** NCC-1701's purpose starts "The owner's personal
  workspace", where the frame has the owner's name: the secret scan's
  personal-term rule keeps the name out of `web/`, so the purpose breaks
  its lines at other words. The live page shows the brain's own words.
- **Name size.** The name is the 28 px `heading`, where the frame draws
  24, which no text style has (`LIBRARY_GAPS.md`, Phone page title 24),
  so it is wider and its line ends 4 px lower.
- **Picture.** The picture is 64 px square, as on T01b and D01, where
  this frame draws 56, which no size token has (`LIBRARY_GAPS.md`, Project
  picture 56). The name and the purpose keep the frame's 16 px gap, so they
  start 8 px right of the frame's.
- **Tab padding.** The selected tab is the library's large item tab, 4 px
  wider than the frame's and 2 px further in from the page's edge
  (`LIBRARY_GAPS.md`, Phone item tabs).
- **Tab row.** The four tabs run past the right edge, as the frame's
  row of five does, and the row scrolls.
- **Tab bar.** The tab bar is the app's shared one in the default order
  (d-105): Home, Inbox, Workspaces, Projects and More. The frame draws
  Inbox, Workspaces, Projects and More.
