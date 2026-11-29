# D02 deviations

What differs from the frame after the fix rounds of the fidelity loop
(`pnpm fidelity projects D02`, 2026-11-28, against the installed library
1.0.0-beta.140), each with its reason. The library gaps are in
`web/src/pages/projects/LIBRARY_GAPS.md`. The reference is Figma node 219:2
"Desktop / Repositories" of page "Project overview" (73:2, d-135); the
layout values below come from that node's Figma record, not the picture.

## Checks

- PNG reference: text, position and icons are not run.
- Rules: pass, so D02 has no `exceptions.json`.
- Review: a blind `fidelity-reviewer` record with no P1 or P2 finding,
  sealed in `review.json`.
- `pnpm fidelity:check-build` cannot take this record: it needs a
  `frame.json`, and a PNG reference has none (`scripts/fidelity/README.md`).

## Deviations

- **Panels.** Under the tiles each repository draws Open PRs, CI jobs and
  Context drift in three columns 20 apart, with D02's rows word for word.
  The headings are `PageHeader` at its pane size (15 px, the count in mono)
  in a 32 px row, where the frame has an 18/24 heading and a 13 px count
  (`LIBRARY_GAPS.md`: Section heading 18/24); the panel sits 10 under the
  row, as the frame's. Inside a panel the drift line sits 8 over the rule
  rows, the rows 2 apart (74 px from row to row, as the frame's) and the CI
  jobs line 10 under the bars, as node 219:242 has them. The panels end 4 px
  higher than the frame's (270 against 274): the frame's panel body grows
  to 248, 4 more than its drift rows need, and the library `Panel` ends
  under its content.
- **PR pills.** Passing (the contract's `inReview`) is the library's
  `done` tone, the frame's green; Failing is `danger` and Draft `idle`,
  the frame's red and grey. A PR row opens nothing, as a Queue row does.
- **PR titles.** The second PR of the-bridge reads "Open a chat's actions
  from the home list on a hold or its ⋯", node 219:226's full text (the "⋯"
  is the row's ⋯ button, not a cut), in two lines as the frame draws it.
  `ListRow` has no title line count, so a longer live title would wrap to a
  third line where the frame stops at two (`LIBRARY_GAPS.md`: List row title
  line count).
- **CI job bars.** The library `HorizontalBarChart` draws each bar's
  minutes once after the bar, as the frame does; its label column and bar
  lengths are the part's own.
- **Drift groups.** Each rule's row has the frame's 13/16 title with its
  paths 2 under it (compact `ListRow`); the paths run on in one text and a
  line breaks after a "/" inside a path, as the frame's do
  ("web/public/AGENTS.md · web/src/pages/" over "workspaces/AGENTS.md"). The
  count ("13 findings", mono) and the 24 px chevron sit at the row's end,
  centred on the row, 10 apart, and the heading counts all 17 findings. The
  chevron opens nothing yet. Group titles for the rules D02 does not draw
  are the app's words (`repositoryPanels.ts`).
- **Context drift line.** The state keeps the frame's words ("Checked in
  worktree lib-beta-133 · 9ddca96a."). The server checks the repository's
  snapshot and gives its commit and the check's time, not a worktree, so the
  live line says "Checked 2h ago · 9ddca96." (the accepted deviation,
  bridge-coord).
- **Run check.** Each repository's Run check posts
  `.../repositories/:repo/drift` on the live page; in the state it does
  nothing.
- **GitHub and Architecture icons.** View on GitHub draws the library's
  external-link icon where the frame draws the GitHub mark, and Architecture
  the linked-nodes icon (`LIBRARY_GAPS.md`: GitHub mark icon, Architecture
  button icon).
- **Owner's name.** NCC-1701's purpose starts "The owner's personal
  workspace", where the frame has the owner's name: the secret scan's
  personal-term rule keeps the name out of `web/`. The rest of the purpose
  is the frame's text.
- **Tabs.** The tab row shows Overview, Repositories, Architecture, QA and
  Ideas, where the frame has no Ideas: Ideas is a shipped increment (d-133),
  as in D01.
- **Top and sides.** The back row, the picture, the name, the purpose and
  Quick chat sit 4 px higher and 4 px further right than the frame's: the
  page starts 24 down with 40 px sides, where the frame has 28 and 36, which
  no spacing token has (`LIBRARY_GAPS.md`: Spacing 28 and 36, as in D01).
  The repository heads and tiles are within 2 px of the frame's in height.
- **Rule between repositories.** The rule over component-library-1701
  sits 32 under the-bridge's panels and its head 24 under the rule, where
  the frame has 28 and 28 (rule 219:372 at 740, card 219:373 at 769): no
  spacing token is 28 (`LIBRARY_GAPS.md`: Spacing 28 and 36). As the
  first card ends 2 px higher than the frame's (710 against 712), the rule
  sits 2 px lower than the frame's and the second repository starts 2 px
  higher (767 against 769), and the second card ends where the frame's does.
- **Text width.** The repository names and roles are about 4 % narrower
  than the frame's: `title` (20/28) and `small` (12) set Geist with no
  tracking, where Figma's glyphs are wider, as on the Projects home.
- **Rail.** The rail is the app's shared one in the default order (d-105,
  d-119), with Artifacts and Toolkit, where the frame draws an older rail
  with Inbox, Workspaces, Projects and More, as in D01.
- **Open PR rows open.** On the live page an Open PR row opens the PR on
  GitHub in a new tab (NCC-208). The frame draws no chevron or link mark on
  the row, so the row shows only the list row's press state.
- **CI job rows open nothing yet.** A press on a CI job row does nothing.
  The library chart has no row press and the server gives no run link;
  NCC-212 adds both.
