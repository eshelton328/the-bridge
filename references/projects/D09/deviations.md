# D09 deviations

What differs from the frame after the fidelity loop
(`pnpm fidelity projects D09`, 2026-11-28, against the installed library
1.0.0-beta.140), each with its reason. The library gaps are in
`web/src/pages/projects/LIBRARY_GAPS.md`.

## Checks

- PNG reference: text, position and icons are not run.
- Rules: pass.
- Review: a blind `fidelity-reviewer` record with no P1 or P2 finding,
  sealed in `review.json`.

## Deviations

- **Owner's name.** The text says "the owner" where the frame has the
  owner's name ("Requirements from the owner", "while the owner speaks"):
  the secret scan's personal-term rule keeps the name out of `web/`. The
  live page shows the record's own words.
- **Text.** The record's text is the library `MarkdownView`: its
  paragraphs and list items are a muted colour, its headings are smaller
  and lighter, with less space above them, the quote is roman with a grey bar, and its
  list items are further apart than the frame's (`LIBRARY_GAPS.md`,
  Reading Markdown). The smaller headings make the text panel shorter than
  the frame's; the Open questions list uses the same view, so its items are
  the same grey and size, further apart, and its panel is taller.
- **Lists.** In the text and the Open questions panel a wrapped list item
  starts its second line under the bullet, where the frame lines it up with
  the item's text; the bullets and the Open questions items sit about 5 to 12 px
  further left; the quote sits about 7 px closer to the paragraph, with its
  text about 5 px closer to its bar; and the text is 14 px where the frame
  has about 15, so some lines break at other words (`LIBRARY_GAPS.md`, Reading
  Markdown).
- **Links.** The link rows are compact `ListRow` rows, 64 px apart where
  the frame's are about 58 (`LIBRARY_GAPS.md`, Link row with a meta
  line), so the Links panel is taller.
- **Decision rows.** A decision's row has no chevron and is no button,
  and its meta line reads "Decision · no page yet (NCC-201)" where the
  frame has "Decision" and a chevron: the app has no decision page yet (an
  open item of f-008 increment one), and a control the app cannot run is
  off with its reason on the page (brain fadac23). Only an idea's row
  opens a page.
- **Make a feature and Park** are off (dimmed), with the line "Make a
  feature (NCC-199) and Park (NCC-200) are not built yet." under them,
  which the frame does not draw, so the action card is taller by that
  line: making a feature is increment four (d-133), and Park needs a
  server route (brain fadac23).
- **Title.** The title is `heading` (28 px), where the frame has about
  24 px, which no text style has (`LIBRARY_GAPS.md`, Idea page title 24).
- **Top.** The back row and the title start about 4 px higher than the
  frame's: the page starts 24 down, as a project's page does, where the
  frame has 28, which no spacing token has (`LIBRARY_GAPS.md`, Spacing 28
  and 36).
- **Rail.** The rail is the app's shared one in the default order
  (d-105, d-119): Inbox, Workspaces, Projects, Artifacts, Toolkit and More.
  The frame draws an older rail with Inbox, Workspaces, Projects and More.
  The page never changes the shared rail (`pages/projects/AGENTS.md`).
- **Sides.** The page has 40 px sides, as a project's page has, where the
  frame has 36, so the content is 4 px narrower on each side
  (`LIBRARY_GAPS.md`, Spacing 28 and 36).
