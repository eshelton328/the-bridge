# T02b deviations

What differs from the frame after the fix rounds of the fidelity loop
(`pnpm fidelity projects T02b`, 2026-11-28, against the installed library
1.0.0-beta.140), each with its reason. The library gaps are in
`web/src/pages/projects/LIBRARY_GAPS.md`. The reference is Figma node 220:2
"iPad mini landscape / Repositories" of page "Project overview" (73:2, d-135);
the layout values below come from that node's Figma record, not the picture.

## Checks

- PNG reference: text, position and icons are not run.
- Rules: pass. The earlier `hiddenOverflow` on
  `main.app-shell__detail` (the page 298 px taller than the frame's 1900)
  is gone now that the landscape layout is drawn, so T02b has no
  `exceptions.json`.
- Review: a blind `fidelity-reviewer` record with no P1 or P2 finding
  (one P3: the-bridge's role and tiles about 2 px lower), sealed in
  `review.json`.
- `pnpm fidelity:check-build` cannot take this record: it needs a
  `frame.json`, and a PNG reference has none (`scripts/fidelity/README.md`).

## Deviations

- **Layout.** At 1133 px the app is in its tablet layout, and a tablet
  Repositories list as wide as `shell.detailWide` (1024; here 1069) draws
  the frame's row: five stat tiles with CI run time, Open PRs beside CI jobs
  (two columns 20 apart) and Context drift across both under them, as node
  220:147 has it. The width decides it, not the orientation, so a 1024 px
  iPad in portrait (a list 960 wide) keeps T02's four tiles and one column.
  The CI jobs line ends with the runs, as the frame's does, with no "a run
  takes" part.
- **Panels.** The headings are `PageHeader` at its pane size (15 px, the
  count in mono) in a 44 px row, where the frame has an 18/24 heading and a
  13 px count (`LIBRARY_GAPS.md`: Section heading 18/24); the panel sits
  10 under the row, as the frame's. Inside a panel the CI jobs line sits 10
  under the last bar, the drift line 8 over the rule rows and the rows 2
  apart, 64 from row to row, as T02 has them (221:250, 221:270); the panels'
  padding is the library `Panel`'s.
- **Rule between repositories.** The rule over component-library-1701
  sits 32 under the-bridge's card and its head 24 under the rule, where the
  tablet frames have 28 and 28 (T02 221:311): no spacing token is 28
  (`LIBRARY_GAPS.md`: Spacing 28 and 36).
- **PR pills.** Passing (the contract's `inReview`) is the library's
  `done` tone, the frame's green; Failing is `danger` and Draft `idle`,
  the frame's red and grey.
- **PR titles.** The second PR of the-bridge reads "Open a chat's actions
  from the home list on a hold or its ⋯", the full title of the four
  Repositories frames (D02 node 219:226; `projectRepositories.ts`), on one line, as the frame draws it;
  the "⋯" is the title's last word (the row's ⋯ button), not a cut.

- **Drift groups.** Each rule's row has the frame's 14/20 title with its
  paths 4 under it (default `ListRow`); the count ("13 findings", mono) and
  the 24 px chevron sit at the row's end, centred on the row, 10 apart. The
  chevron opens nothing yet.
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
  personal-term rule keeps the name out of `web/`.
- **Tabs.** The tab row shows Overview, Repositories, Architecture, QA and
  Ideas, where the frame has no Ideas: Ideas is a shipped increment (d-133),
  as in T01b.
- **Top and sides.** The back row, the picture, the name and the purpose
  sit about 4 px higher than the frame's: the page starts 24 down, where the
  frame has 28, which no spacing token has (`LIBRARY_GAPS.md`: Spacing 28
  and 36, as in D01 and D02).
- **Text width.** The repository names and roles are about 4 % narrower
  than the frame's: `title` (20/28) and `small` (12) set Geist with no
  tracking, where Figma's glyphs are wider, as on the Projects home.
- **Tab bar.** The tab bar is the app's shared one in the default order
  (d-105, d-119), with Home and Artifacts, where the frame draws an older bar
  with Inbox, Workspaces, Projects and More, as in T01b.
- **Open PR rows open.** On the live page an Open PR row opens the PR on
  GitHub in a new tab (NCC-208). The frame draws no chevron or link mark on
  the row, so the row shows only the list row's press state.
- **CI job rows open nothing yet.** A press on a CI job row does nothing.
  The library chart has no row press and the server gives no run link;
  NCC-212 adds both.
