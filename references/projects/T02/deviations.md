# T02 deviations

What differs from the frame after the fix rounds of the fidelity loop
(`pnpm fidelity projects T02`, 2026-11-28, against the installed library
1.0.0-beta.140), each with its reason. The library gaps are in
`web/src/pages/projects/LIBRARY_GAPS.md`. The reference is Figma node 221:2
"iPad mini / Repositories" of page "Project overview" (73:2, d-135); the
layout values below come from that node's Figma record, not the picture.

## Checks

- PNG reference: text, position and icons are not run.
- Rules: pass (no finding, nothing excepted), so T02 has no
  `exceptions.json`: its five tabs fit the 744 px row, so the tab row has
  no `hiddenOverflow` as M01 and M02 have.
- Review: a blind `fidelity-reviewer` record with no P1 or P2 finding,
  sealed in `review.json`.
- `pnpm fidelity:check-build` cannot take this record: it needs a
  `frame.json`, and a PNG reference has none (`scripts/fidelity/README.md`).

## Deviations

- **Repository head.** As in the frame, Architecture and View on GitHub sit
  at the head's end, centred on the name and role, and component-library-1701's
  release pill (v1.0.0-beta.133) wraps under its name: the name and role take
  the room the buttons leave. The buttons go under the role only when they do
  not fit beside the name (a 430 px tablet layout, the phone). When the release pill wraps under the name, it sits 4 under the name, where the frame has about 5 (no spacing token is 5), and the role sits 4 under the pill: so in component-library-1701's head the role and the stat tiles sit about 2 px lower than the frame's.
- **Layout.** At 744 px the list is narrower than `shell.detailWide`, so it
  draws the frame's portrait column: four stat tiles (no CI run time) and
  Open PRs, CI jobs and Context drift one under the other, 20 apart (node
  221:137). The CI jobs line ends with a run's minutes ("a run takes 6.9
  min."), as the frame's does.
- **Panels.** The headings are `PageHeader` at its pane size (15 px, the
  count in mono) in a 44 px row, where the frame has an 18/24 heading and a
  13 px count (`LIBRARY_GAPS.md`: Section heading 18/24). Inside a panel the
  CI jobs line sits 10 under the last bar (node 221:250 at 146, the last bar
  row ending at 136), the drift line 8 over the rule rows and the rows 2
  apart, 64 from row to row (221:270, rows at 0, 64 and 128), as the frame
  has them. The first card ends at 1190, as the frame's.
- **Rule between repositories.** The rule over component-library-1701
  sits 32 under the-bridge's card and its head 24 under the rule, where the
  frame has 28 and 28 (rule 221:311 at 1218, card 221:312 at 1247): no
  spacing token is 28 (`LIBRARY_GAPS.md`: Spacing 28 and 36). The rule sits
  4 px lower than the frame's and the second repository starts where the
  frame's does (1247); the second card ends 2 px lower (2149 against 2147).
- **PR pills.** Passing (the contract's `inReview`) is the library's
  `done` tone, the frame's green; Failing is `danger` and Draft `idle`.
- **PR titles.** The second PR of the-bridge reads "Open a chat's actions
  from the home list on a hold or its ⋯", the full title of the four
  Repositories frames (D02 node 219:226; `projectRepositories.ts`), on one line, as the frame draws it;
  the "⋯" is the title's last word (the row's ⋯ button), not a cut.

- **Drift groups.** Each rule's row has the frame's 14/20 title with its
  paths 4 under it (default `ListRow`). The paths are `mono` (Mono 12/16),
  as node 221:276 has them ("web/src/pages/workspaces/AGENTS.md · server/src/adapters/AGENTS.md"
  475 wide on one line), and the count ("13 findings") is `mono` too, as
  node 221:280 (80 wide; Figma's line is 17, the token's 16 on the 4 px
  grid). The count and the 24 px chevron sit at the row's end, centred on
  the row, 10 apart. The chevron opens nothing yet.
- **Context drift line.** The state keeps the frame's words ("Checked in
  worktree lib-beta-133 · 9ddca96a."). The server checks the repository's
  snapshot and gives its commit and the check's time, not a worktree, so the
  live line says "Checked 2h ago · 9ddca96." (the accepted deviation, as in
  D02).
- **GitHub and Architecture icons.** View on GitHub draws the library's
  external-link icon where the frame draws the GitHub mark, and Architecture
  the linked-nodes icon (`LIBRARY_GAPS.md`: GitHub mark icon, Architecture
  button icon).
- **Owner's name.** NCC-1701's purpose starts "The owner's personal
  workspace", where the frame has the owner's name: the secret scan's
  personal-term rule keeps the name out of `web/`, so the purpose wraps at
  another word.
- **Tabs.** The tab row shows Overview, Repositories, Architecture, QA and
  Ideas, where the frame has no Ideas: Ideas is a shipped increment (d-133),
  as in T01. The tab row sits about 4 px lower under the purpose than the
  frame's (about 62 px from the purpose's last line to the tab labels,
  against the frame's 58): the tabs sit 32 under the purpose, where the frame
  has 28, which no spacing token has (`LIBRARY_GAPS.md`: Spacing 28 and 36).
  With the page starting 4 px higher (Top, below), the tab row and the
  content under it end 0 to 4 px lower than the frame's.
- **Top.** The back row, the picture, the name and the purpose sit about 4 px
  higher than the frame's: the page starts 24 down, where the frame has 28,
  which no spacing token has (`LIBRARY_GAPS.md`: Spacing 28 and 36, as in
  D01 and D02).
- **Picture.** The picture is 64 px square, as on T02b and D02, where
  this frame draws 56, which no size token has (`LIBRARY_GAPS.md`, Project
  picture 56; NCC-207 adds the 56 px size). The name and the purpose keep
  the frame's 16 px gap, so they start 8 px right of the frame's.
- **Background.** The star dots of the page's background differ from the
  frame's in number, size and place: the background is the app's shared
  random one, so no render draws the frame's dots.
- **Text width.** The page title, the repository names and roles, the CI
  jobs lines and the Context drift lines are about 4 to 6 % narrower than
  the frame's: `title` (20/28) and `small` (12) set Geist with no
  tracking, where Figma's glyphs are wider, as on the Projects home.
- **Tab bar.** The tab bar is the app's shared one in the default order
  (d-105, d-119), with Home and Artifacts, where the frame draws an older bar
  with Inbox, Workspaces, Projects and More, as in T01.
- **Open PRs pager.** With more than 10 open PRs, the panel shows 10 at a
  time over the library `Pager`; the frame draws 2 PRs and no pager, so this
  state draws none (NCC-205). 10 is the first of the `[10, 25, 50]` sizes
  that the Chats and Ideas panels use.
