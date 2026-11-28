# D02 deviations

What differs from the frame after round 1 of the fidelity loop
(`pnpm fidelity projects D02`, 2026-11-28, against the installed library
1.0.0-beta.135), each with its reason. The library gaps are in
`web/src/pages/projects/LIBRARY_GAPS.md`. The reference is Figma node 219:2
"Desktop / Repositories" of page "Project overview" (73:2, d-135).

## Checks

- PNG reference: text, position and icons are not run.
- Rules: pass.
- Review: `noReview` until a blind `fidelity-reviewer` record of the
  side-by-side is given with `--review` and sealed in `review.json`. Until
  then `pnpm check:reviews` fails on D02. The other Projects seals (D01,
  T01, T01b, M01, D10, T10, T10b, M10) are stale too, as the page's
  stories and source changed; they need a new review.
- `pnpm fidelity:check-build` cannot take this record: it needs a
  `frame.json`, and a PNG reference has none (`scripts/fidelity/README.md`).
  Text and position are not run, so the record gives them as null.

## Deviations

- **Panels.** Each repository shows its head and its five stat tiles only.
  The Open PRs panel, the CI jobs panel and the Context drift panel with Run
  check under the tiles are the next PR (d-135 web PR 2), so the second
  repository starts higher on the page and the page ends under its tiles.
- **GitHub and Architecture icons.** View on GitHub draws the library's
  external-link icon where the frame draws the GitHub mark, and
  Architecture the linked-nodes icon (`LIBRARY_GAPS.md`: GitHub mark icon,
  Architecture button icon).
- **Owner's name.** NCC-1701's purpose starts "The owner's personal
  workspace", where the frame has the owner's name: the secret scan's
  personal-term rule keeps the name out of `web/`. The rest of the
  purpose is the frame's text.
- **Tabs.** The tab row shows Overview, Repositories, QA and Ideas, where the
  frame shows Overview, Repositories, Architecture and QA: only the tabs of
  shipped increments show (d-133), as in D01.
- **Top and sides.** The back row, the picture, the name and the purpose
  sit 4 px higher and 4 px further right than the frame's: the page starts
  24 down with 40 px sides, where the frame has 28 and 36, which no spacing
  token has (as in D01). The repository heads and tiles are within
  2 px of the frame's in height.
- **Text width.** The repository names and roles are about 4 % narrower than
  the frame's: `title` (20/28) and `small` (12) set Geist with no tracking,
  where Figma's glyphs are wider, as on the Projects home.
- **Rail.** The rail is the app's shared one in the default order (d-105,
  d-119), with Artifacts and Toolkit, where the frame draws an older rail
  with Inbox, Workspaces, Projects and More, as in D01.
