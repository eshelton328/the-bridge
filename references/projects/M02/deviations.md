# M02 deviations

What differs from the frame after the fix rounds of the fidelity loop
(`pnpm fidelity projects M02`, 2026-11-28, against the installed library
1.0.0-beta.140), each with its reason. The library gaps are in
`web/src/pages/projects/LIBRARY_GAPS.md`. The reference is Figma node 222:2
"Phone / Repositories" of page "Project overview" (73:2, d-135); the layout
values below come from that node's Figma record, not the picture.

## Checks

- PNG reference: text, position and icons are not run.
- Rules: pass, with one exception (`exceptions.json`): the
  `hiddenOverflow` on the phone tab row
  (`[data-figma="project tabs"] > div.item-tabs__root > div.item-tabs__list:nth-of-type(1)`,
  scrollWidth 531 against clientWidth 374). The frame draws its tab row past
  the right edge too (Architecture ends at the screen's edge and QA is past
  it), and the row scrolls, as in M01.
- Review: a blind `fidelity-reviewer` record with no P1 or P2 finding,
  sealed in `review.json`.
- `pnpm fidelity:check-build` cannot take this record: it needs a
  `frame.json`, and a PNG reference has none (`scripts/fidelity/README.md`).

## Deviations

- **Layout.** As in the frame, each repository card is one column 358 wide:
  the head, the stat tiles two by two (CI pass rate, PR merge time, Open PRs,
  Drift findings; no CI run time, node 222:95), then Open PRs, CI jobs and
  Context drift one under the other, 20 apart (node 222:138). The CI jobs
  line ends with a run's minutes ("a run takes 6.9 min."), as the frame's
  does, and the buttons say Architecture and GitHub.
- **Drift groups.** Each rule's row has the frame's 14/20 title with its
  count ("13 findings", mono) under it and the 24 px chevron alone at the
  row's end, centred on the row; the phone shows no paths, as the frame. The
  rows are about 2 px closer than the frame's. The chevron opens nothing yet.
- **Panels.** The headings are `PageHeader` at its pane size (15 px, the
  count in mono) in a 44 px row, where the frame has an 18/24 heading and a
  13 px count (node 222:141; `LIBRARY_GAPS.md`: Section heading 18/24). The
  panels' inner padding is the library `Panel`'s, so each panel ends a few
  px from the frame's and the page runs a little longer. In each CI jobs
  panel the line sits 4 under the last bar (the panel's phone gap), about
  21 px from the last bar row to the line where the frame has about 26.
- **PR pills.** Passing (the contract's `inReview`) is the library's
  `done` tone, the frame's green; Failing is `danger` and Draft `idle`.
- **PR titles.** The second PR of the-bridge reads "Open a chat's actions
  from the home list on a hold or its ⋯", the full title of the four
  Repositories frames (D02 node 219:226; `projectRepositories.ts`), in two lines, as the frame draws it;
  the "⋯" is the title's last word (the row's ⋯ button), not a cut.

- **Context drift line.** The state keeps the frame's words ("Checked in
  worktree lib-beta-133 · 9ddca96a."). The server checks the repository's
  snapshot and gives its commit and the check's time, not a worktree, so the
  live line says "Checked 2h ago · 9ddca96." (the accepted deviation, as in
  D02).
- **GitHub and Architecture icons.** GitHub draws the library's
  external-link icon where the frame draws the GitHub mark, and Architecture
  the linked-nodes icon (`LIBRARY_GAPS.md`: GitHub mark icon, Architecture
  button icon).
- **Owner's name.** NCC-1701's purpose starts "The owner's personal
  workspace", where the frame has the owner's name: the secret scan's
  personal-term rule keeps the name out of `web/`, so the purpose breaks its
  lines at other words.
- **Head.** The name is the 28 px `heading` where the frame draws 24, and
  the picture 64 px square where the frame draws 56 (`LIBRARY_GAPS.md`:
  Phone page title 24, Project picture 56), as in M01, so the tabs and the
  first repository start about 8 px lower than the frame's.
- **Tabs.** The tab row shows Overview, Repositories, Architecture, QA and
  Ideas, where the frame has no Ideas: Ideas is a shipped increment (d-133),
  as in M01. The selected tab is the library's large item tab, a little
  wider than the frame's, and the row starts about 5 px further right
  (`LIBRARY_GAPS.md`: Phone item tabs: `ItemTabs` size `lg` has 14 px
  inline padding and starts 2 px in). Both rows run past the right edge and
  scroll, so QA and Ideas show only after a scroll.
- **Spacing.** The page keeps the home's 24 top, where the project page's
  frames have 28, which no spacing token has (`LIBRARY_GAPS.md`: Spacing 28
  and 36, as in D02).
- **Background.** The star dots of the page's background differ from the
  frame's in number, size and place: the background is the app's shared
  random one, so no render draws the frame's dots.
- **Rule between repositories.** The rule over component-library-1701 sits 20 under the-bridge's card, as the frame's, and its head 24 under the rule, where the frame has about 28, which no spacing token has (`LIBRARY_GAPS.md`: Spacing 28 and 36), as on the desktop and the tablet.
- **Text width.** The repository names and roles are about 4 % narrower
  than the frame's: `title` (20/28) and `small` (12) set Geist with no
  tracking, where Figma's glyphs are wider, as on the Projects home.
- **Tab bar.** The tab bar is the app's shared one in the default order
  (d-105, d-119), with Home, Inbox, Workspaces, Projects and More, where the
  frame draws an older bar with Inbox, Workspaces, Projects and More, as in
  M01.
- **Open PRs pager.** With more than 10 open PRs, the panel shows 10 at a
  time over the library `Pager`; the frame draws 2 PRs and no pager, so this
  state draws none (NCC-205). 10 is the first of the `[10, 25, 50]` sizes
  that the Chats and Ideas panels use.
