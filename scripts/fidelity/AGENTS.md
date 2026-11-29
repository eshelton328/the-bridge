# fidelity

The scripted checks of the fidelity loop (`pnpm fidelity`, `pnpm
fidelity:refs`, `pnpm fidelity:check-build`). They compare a rendered
page state with its Figma frame in
[../../references/AGENTS.md](../../references/AGENTS.md). The loop is in
the owner's brain:
`engine/projects/ncc-1701/product/features/f-005-the-bridge/fidelity-loop.md`.

Read [README.md](README.md) when you run the loop for one frame, read a
report, write an `exceptions.json` or need what `fidelity:check-build`
rejects.

## Rules

- Never add an exception, raise the tolerance or change a check to make
  a frame pass when the render is wrong. Fix the screen.
- Every exception needs a reason. A `missing` exception names the Figma
  text layers it covers by id (d-101).
- Each new error type that a reviewer or the owner finds becomes a check
  here, with a test.
- Test the pure functions in `*.test.ts` beside them (`pnpm test:scripts`).
- `inPage.ts` runs in the browser: no function in it may use anything
  from its module scope. Put a decision in a pure helper, pass it to
  `collectPage` through `collectPageScript`, and test it in
  `inPage.test.ts`.
- A frame with a status bar renders one viewport the bar's height shorter,
  and all three checks measure that render (d-089, d-102).
- A PNG reference (`reference.json`, d-119) has no Figma layers: it runs
  the rule check and reports text, position and icons as not run, under
  the label `PNG reference: text, position and icons not checked`. It
  passes only with a `fidelity-reviewer` record of its own render with no
  P1 or P2 finding (`--review`, `pngReview.ts`), whatever `--checks`
  says. `--checks` with text, position or icons fails a PNG frame; it
  never passes one. Nothing about a PNG reference changes a Figma
  frame's checks.
- A passing `--review` run saves the record, sealed with a hash of its
  inputs, as the frame's `review.json`; commit it. `--review` builds
  Storybook and refuses `--skip-build`, so it never seals an old render. `pnpm check:reviews`
  (CI) fails a built PNG frame whose record is missing, stale or edited
  (`reviewSeal.ts`). Never write or edit a `review.json` by hand.
- A `--review` seal also keeps `renderSha256`, the hash of the exact PNG
  the reviewer read. `--reseal-unchanged` (never in CI, never at a
  1-minute load of 12 or more, one frame at a time) moves a stale seal to
  the current inputs only when the frame's new render is byte for byte
  that PNG; it never writes `renderSha256`. A different render, an edited,
  failing or other frame's record and a seal without `renderSha256` need a
  new review (NCC-218).
- The seal's inputs skip a `server/src` file that only a whole
  `import type` or `export type` statement names; an inline `type` import
  is a value import and stays. `pnpm check:seal-graph` (CI, after
  `pnpm build-storybook`) fails when Storybook's module graph loads a
  repository file that a PNG frame's seal does not hash (`sealGraph.ts`).
- `--sealed` (CI) takes the committed `review.json` as the reviewer's
  gate of each PNG frame, only while its inputs hash is current
  (`sealedReviewGate`). It never seals, and it cannot go with `--review`.
- The `fidelity-builder` agent's hooks call `pnpm fidelity:check-build`
  (`buildRecord.ts`); change its checks only with that agent in the
  owner's brain (`engine/projects/ncc-1701/toolkit/agents/`, d-040).
