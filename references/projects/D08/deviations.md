# D08, T08, T08b and M08 deviations

What the live Ideas tab (`/projects/ncc-1701?tab=ideas`, real data, 2026-11-29) draws differently from the
Ideas frames, each with its reason. The column shares, the search and chip sizes and the Rows select come from
the Figma record of nodes 262:2, 264:2, 263:2 and 265:2 (page 73:2), not the pictures.

- **New idea** shows off on every size, with a tooltip that names the reason: making an idea record is
  increment four (d-133), and NCC-215 adds it.
- **T08b** shows the T08 columns (Idea, State, Updated), not Tags and Kind, and the search takes the full row,
  not 320 px: `DataTable` and `DataTableToolbar` have no wide tablet layout
  (`web/src/pages/projects/LIBRARY_GAPS.md`).
- **Text size**: the frames are drawn at the Small text size. At Default, the app's first size (d-122), the
  text is about 2 px larger and a row is 63 px high, not 55. A render with Small set has rows 55 px apart, as
  D08 has them.
- **The data** is the brain's: no idea has tags yet, so the live tab has no chips and an empty Tags column, and
  the summaries are the records' first paragraphs, often longer than the frames' one line (cut with an
  ellipsis on a desktop or tablet, in full on a phone card).
