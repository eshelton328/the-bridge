# D06 deviations

What differs from the frame (`pnpm fidelity projects D06`, 2026-11-29, against the installed library
1.0.0-beta.142), each with its reason. The library gaps are in
`web/src/pages/projects/LIBRARY_GAPS.md`.

## Checks

- PNG reference: text, position and icons are not run.
- Rules: pass.
- Review: a blind `fidelity-reviewer` record with no P1 or P2 finding,
  sealed in `review.json`.

## Deviations

- **Row order.** The rows are in Asked order, newest first (f-008 increment three, R5): 40 min, 2 h, 5 h and 1 d ago before merge. The frame lists them 2 h, 1 d, 40 min and 5 h ago, though its Asked head has the sort mark.
- **Section headings.** "Before merge" and "After merge" are `PageHeader` at its pane size (15 px, the count in mono), where the frame has an 18/24 heading and a 13 px count: no text style is 18 px (`LIBRARY_GAPS.md`, Section heading 18/24).
- **Part gap.** The search row, Before merge and After merge are 24 apart, where the frame has 28, which no spacing token has (`LIBRARY_GAPS.md`, Spacing 28 and 36).
- **Issue IDs.** Before merge, the work's second line is the PR number, as the frame draws it; the issue IDs are in the state's data only.
- **Row buttons.** Launch, Stop and Stop all are off on every row: the server has no launch or stop route yet (NCC-202). The frame draws them on. A line under Before merge says why they are off and names NCC-202 (brain fadac23); no frame draws it, so the table sits lower by the line and one 16 px gap. Open on an After merge row works: it opens the served app in a new tab (R10). The library's disabled secondary button (Launch) draws its label in `fg.muted` at full strength, where the frame dims its off Launch on the CI failing row (`LIBRARY_GAPS.md`, Disabled secondary button). A play test checks that every Launch is disabled.
- **Tabs.** The tab row shows Overview, Repositories, Architecture, QA and Ideas, where the frame has no Ideas tab: Ideas is a shipped tab of the page (d-133), after QA.
- **Quick chat** shows as the frame draws it; no frame draws its
  composer, so it is the library Dialog on every size, and in a state
  it opens nothing.
- **Owner's name.** NCC-1701's purpose starts "The owner's personal
  workspace", where the frame has the owner's name: the secret scan's
  personal-term rule keeps the name out of `web/`. The live page shows
  the brain's own words.
- **Top.** The back row with Quick chat, the picture, the name and the
  purpose sit 4 px higher than the frame's: the page starts 24 down, as the
  home does, where the frame has 28, which no spacing token has. The tabs
  are where the frame draws them, so the gap above them is 4 px larger.
- **Rail.** The rail is the app's shared one in the default order
  (d-105, d-119): Inbox, Workspaces, Projects, Artifacts, Toolkit and More.
  The frame draws an older rail with Inbox, Workspaces, Projects and More.
  The page never changes the shared rail (`pages/projects/AGENTS.md`).
- **Sides.** The page has 40 px sides, as the home has, where the frame
  has 36, so the header and the tabs are 4 px right of the frame's.
