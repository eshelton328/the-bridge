// Tests for the pure parts of the text size check. Run with `pnpm test:scripts`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addCounts,
  layoutOf,
  newProblems,
  outBy,
  overlapBy,
  overlapPairs,
  coversByDesign,
  overlapsOf,
  shownBox,
  splitAccepted,
  problemsOf,
  mergeShards,
  parseShard,
  shardOf,
  type ShardResult,
  verdictOf,
  type SizeCounts,
  type TextMeasure,
  type TopRun,
} from './textSizesLib.ts'

const edges = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom })

// A run in the story root: its match is the root's name and the path inside it, as measureText gives it.
const inRoot = (key: string) => `#storybook-root~0/${key}`

const measure = (over: Partial<TextMeasure>): TextMeasure => ({
  key: over.key ?? 'div:1/span:2',
  match: inRoot(over.key ?? 'div:1/span:2'),
  text: 'Projects',
  box: edges(10, 10, 60, 26),
  holder: edges(10, 10, 60, 26),
  holderVisible: true,
  clippers: [],
  truncated: false,
  truncatedCuts: false,
  ...over,
})

void test('the layout comes from the first frame of a state file', () => {
  assert.equal(layoutOf("frames: [{ id: 'M1', node: '1:2', viewport: 'phone' }]"), 'phone')
  assert.equal(layoutOf('frames: [{ id: "T3", viewport: "tablet" }, { viewport: "desktop" }]'), 'tablet')
  assert.equal(layoutOf('no frame'), undefined)
})

void test('outBy gives the worst side', () => {
  assert.equal(outBy(edges(0, 0, 10, 10), edges(0, 0, 10, 10)), 0)
  assert.equal(outBy(edges(-3, 0, 14, 10), edges(0, 0, 10, 10)), 4)
  assert.equal(outBy(edges(0, 0, 10, 19), edges(0, 0, 10, 10)), 9)
})

void test('text inside its holder and its clippers is no problem', () => {
  assert.deepEqual(problemsOf([measure({ clippers: [edges(0, 0, 100, 40)] })]), [])
})

void test('text an ancestor cuts is clipped, also by a few px at the bottom', () => {
  const cut = problemsOf([measure({ box: edges(10, 10, 60, 30), clippers: [edges(0, 0, 100, 26)] })])
  assert.deepEqual(cut, [
    { key: 'div:1/span:2', match: inRoot('div:1/span:2'), text: 'Projects', kind: 'clipped', by: 4 },
  ])
})

void test('less than a px of rounding is no problem', () => {
  assert.deepEqual(problemsOf([measure({ box: edges(10, 10, 60.6, 26), clippers: [edges(0, 0, 60, 26)] })]), [])
})

void test('text that spills out of a visible holder overflows; a hidden holder is a clipper instead', () => {
  assert.deepEqual(problemsOf([measure({ box: edges(10, 10, 72, 26) })]), [
    { key: 'div:1/span:2', match: inRoot('div:1/span:2'), text: 'Projects', kind: 'overflow', by: 12 },
  ])
  assert.deepEqual(problemsOf([measure({ box: edges(10, 10, 72, 26), holderVisible: false })]), [])
})

void test('an ellipsis or a line clamp that shows all its text is no problem', () => {
  assert.deepEqual(
    problemsOf([measure({ box: edges(10, 10, 90, 26), clippers: [edges(0, 0, 60, 26)], truncated: true })]),
    [],
  )
})

void test('an ellipsis that hides text is new at a larger size unless Small hides it there too', () => {
  const cut = measure({
    box: edges(10, 10, 90, 26),
    clippers: [edges(0, 0, 60, 26)],
    truncated: true,
    truncatedCuts: true,
  })
  assert.deepEqual(problemsOf([cut]), [
    { key: 'div:1/span:2', match: inRoot('div:1/span:2'), text: 'Projects', kind: 'truncated', by: 0 },
  ])
  assert.deepEqual(newProblems([], problemsOf([cut])).length, 1)
  assert.deepEqual(newProblems(problemsOf([cut]), problemsOf([cut])), [])
})

void test('only the problems Small does not have are new', () => {
  const small = [{ key: 'a', match: 'a', text: 'x', kind: 'clipped' as const, by: 3 }]
  const large = [
    { key: 'a', match: 'a', text: 'x', kind: 'clipped' as const, by: 6 },
    { key: 'a', match: 'a', text: 'x', kind: 'overflow' as const, by: 2 },
    { key: 'b', match: 'b', text: 'y', kind: 'clipped' as const, by: 2 },
  ]
  assert.deepEqual(
    newProblems(small, large).map((p) => `${p.kind} ${p.key}`),
    ['overflow a', 'clipped b'],
  )
})

void test('newProblems compares by match: a portal that moved keeps its cuts old, a cut in another root is new', () => {
  // phoneFork on the-bridge#567: the fork dialog's portal was <body> child 16 at Small and 15 at Large.
  const label = 'div dialog.backdrop dialog[Fork chat]~0/div:1/div:0/label:0'
  const small = [{ key: 'div:16/div:1/div:0/label:0', match: label, text: 'NAME', kind: 'clipped' as const, by: 44 }]
  const moved = { key: 'div:15/div:1/div:0/label:0', match: label, text: 'NAME', kind: 'clipped' as const, by: 44 }
  assert.deepEqual(newProblems(small, [moved]), [])
  // The same place in another root (a menu now where the dialog was) is a new cut, though its old key matches.
  const other = {
    key: 'div:16/div:1/div:0/label:0',
    match: 'div menu.positioner menu[Model]~0/div:1/div:0/label:0',
    text: 'NAME',
    kind: 'clipped' as const,
    by: 44,
  }
  assert.deepEqual(newProblems(small, [other]), [other])
})

void test('a cut planted at Small shows in the Small count, and the counts add up by page', () => {
  const smallCut = problemsOf([measure({ box: edges(10, 10, 60, 30), clippers: [edges(0, 0, 100, 26)] })])
  const counts: Record<string, SizeCounts> = {}
  addCounts(counts, 'inbox', smallCut, { default: [], large: [] })
  assert.deepEqual(counts, { inbox: { small: 1, default: 0, large: 0 } })
  const spill = problemsOf([measure({ key: 'b', box: edges(10, 10, 72, 26) })])
  addCounts(counts, 'inbox', [], { default: [], large: newProblems(smallCut, spill) })
  addCounts(counts, 'toolkit', [], { default: [], large: [] })
  assert.deepEqual(counts, { inbox: { small: 1, default: 0, large: 1 }, toolkit: { small: 0, default: 0, large: 0 } })
})

void test('a word broken across lines is a problem, with the number of such words', () => {
  assert.deepEqual(problemsOf([measure({ brokenWords: 2 })]), [
    { key: 'div:1/span:2', match: inRoot('div:1/span:2'), text: 'Projects', kind: 'broken-word', by: 2 },
  ])
  assert.deepEqual(problemsOf([measure({ brokenWords: 0 })]), [])
})

void test('a form field shorter than its line is clipped, a field that fits is not', () => {
  assert.deepEqual(problemsOf([measure({ text: 'Reply to Codex', fieldShort: 5.6 })]), [
    { key: 'div:1/span:2', match: inRoot('div:1/span:2'), text: 'Reply to Codex', kind: 'field-clipped', by: 6 },
  ])
  assert.deepEqual(problemsOf([measure({ fieldShort: 0.5 })]), [])
})

void test('overlapBy gives the shared size on the smaller axis', () => {
  assert.equal(overlapBy(edges(0, 0, 10, 10), edges(20, 0, 30, 10)), 0)
  assert.equal(overlapBy(edges(0, 0, 100, 20), edges(90, 5, 200, 15)), 10)
})

void test('a run painted over text is an overlap, keyed by the run on top, once', () => {
  const line = measure({
    key: 'div:0/p:1',
    match: inRoot('div:0/p:1'),
    text: 'The workbench suits long',
    box: edges(0, 100, 300, 120),
  })
  const chip = measure({
    key: 'div:0/div:2/span:0',
    match: inRoot('div:0/div:2/span:0'),
    text: '60 : 40',
    box: edges(280, 102, 400, 118),
  })
  const pairs = overlapPairs([line, chip])
  assert.deepEqual(
    pairs.map((p) => [p.by, p.x, p.y]),
    [[16, 290, 110]],
  )
  assert.deepEqual(overlapsOf(pairs, [run('div:0/div:2/span:0')]), [
    {
      key: 'div:0/div:2/span:0',
      match: inRoot('div:0/div:2/span:0'),
      text: '60 : 40 over The workbench suits long',
      kind: 'overlap',
      by: 16,
    },
  ])
  const second = measure({
    key: 'div:0/p:3',
    match: inRoot('div:0/p:3'),
    text: 'line two',
    box: edges(280, 104, 320, 118),
  })
  const three = overlapPairs([line, chip, second])
  const onTop = three.map((p) => run(p.a.key === 'div:0/p:1' && p.b.key === 'div:0/p:3' ? null : 'div:0/div:2/span:0'))
  assert.equal(three.length, 3)
  assert.equal(overlapsOf(three, onTop).length, 1)
  assert.deepEqual(overlapsOf(three, [run('div:9/span:0'), run('div:9/span:0'), run('div:9/span:0')]), [])
})

void test('a pair that a third element covers, as an open menu does, is no overlap', () => {
  const line = measure({ key: 'div:0/p:1', box: edges(0, 100, 300, 120) })
  const other = measure({ key: 'div:0/p:2', box: edges(0, 104, 300, 124) })
  assert.deepEqual(overlapsOf(overlapPairs([line, other]), [run(null)]), [])
})

void test('the same run on top at Small makes the overlap not new, wherever the text under it moved', () => {
  const chip = measure({
    key: 'menu:0/span:0',
    match: inRoot('menu:0/span:0'),
    text: 'Side chat',
    box: edges(0, 100, 100, 120),
  })
  const small = overlapsOf(overlapPairs([chip, measure({ key: 'p:1', box: edges(0, 100, 300, 120) })]), [
    run('menu:0/span:0'),
  ])
  const large = overlapsOf(overlapPairs([chip, measure({ key: 'p:2', box: edges(0, 100, 300, 120) })]), [
    run('menu:0/span:0'),
  ])
  assert.equal(small.length, 1)
  assert.deepEqual(newProblems(small, large), [])
})

void test('touching line boxes, nested holders, fields and ellipsis text make no pair', () => {
  const a = measure({ key: 'div:0/p:1', box: edges(0, 100, 300, 120) })
  assert.deepEqual(overlapPairs([a, measure({ key: 'div:0/p:2', box: edges(0, 118, 300, 138) })]), [])
  assert.deepEqual(overlapPairs([a, measure({ key: 'div:0/p:1/b:0', box: edges(10, 100, 50, 120) })]), [])
  assert.deepEqual(
    overlapPairs([a, measure({ key: 'div:0/input:3', box: edges(0, 100, 300, 120), fieldShort: 0 })]),
    [],
  )
  assert.deepEqual(overlapPairs([a, measure({ key: 'div:0/p:4', box: edges(0, 100, 300, 120), truncated: true })]), [])
})

void test('only the shown part of a run counts: text scrolled out of view or clipped overlaps nothing', () => {
  const header = measure({
    key: 'header:0/span:0',
    match: inRoot('header:0/span:0'),
    text: 'Source',
    box: edges(0, 0, 100, 20),
  })
  const row = measure({ key: 'main:1/p:0', box: edges(0, 5, 300, 25), scroller: edges(0, 30, 400, 800) })
  assert.equal(shownBox(row), null)
  assert.deepEqual(overlapPairs([header, row]), [])
  const half = measure({ key: 'main:1/p:1', box: edges(0, 10, 300, 40), scroller: edges(0, 15, 400, 800) })
  assert.deepEqual(shownBox(half), edges(0, 15, 300, 40))
  assert.equal(overlapPairs([header, half]).length, 1)
})
/** The run on top in a layer of the page's own flow, unless a test names the layer. */
function run(key: string | null, layer: TopRun['layer'] = null, pointerEvents = 'auto'): TopRun {
  return { key, layer, pointerEvents }
}

void test('a named drag-time layer that takes no pointer covers text by design', () => {
  assert.equal(coversByDesign(run('x', 'resizeReadout', 'none')), true)
  assert.equal(coversByDesign(run('x', 'paneDropZone', 'none')), true)
  assert.equal(coversByDesign(run('x', 'sidebarDrag', 'none')), true)
  assert.equal(coversByDesign(run('x', 'sidebarDrag', 'auto')), false)
  assert.equal(coversByDesign(run('x', 'tabBar')), true)
})

void test('a planted overlay over text that is no named drag-time layer still counts', () => {
  const chip = measure({
    key: 'div:0/div:4/span:0',
    match: inRoot('div:0/div:4/span:0'),
    text: 'Saved',
    box: edges(0, 100, 80, 120),
  })
  const line = measure({
    key: 'div:0/p:1',
    match: inRoot('div:0/p:1'),
    text: 'the pane text',
    box: edges(0, 100, 300, 120),
  })
  const pairs = overlapPairs([chip, line])
  // A toast placed over the page that takes no pointer, as the readout does, but not named.
  assert.deepEqual(
    overlapsOf(pairs, [run(chip.key, 'other', 'none')]).map((p) => p.kind),
    ['overlap'],
  )
  // The readout's own part that takes the pointer is no drag-time layer: it would stay over the text.
  assert.deepEqual(
    overlapsOf(pairs, [run(chip.key, 'resizeReadout', 'auto')]).map((p) => p.kind),
    ['overlap'],
  )
  assert.deepEqual(
    overlapsOf(pairs, [run(chip.key, 'paneDropZone', 'auto')]).map((p) => p.kind),
    ['overlap'],
  )
  assert.deepEqual(overlapsOf(pairs, [run(chip.key, 'resizeReadout', 'none')]), [])
})

void test('splitAccepted keeps an accepted cut out of the failures, only at its state, size, kind and text', () => {
  const cut = {
    states: ['workspaces/phoneChat'],
    sizes: ['large'],
    kind: 'truncated',
    text: 'Read notes.md',
    reason: 'd-131: a tool-call line stays one line',
  } as const
  const at = (state: string, size: 'default' | 'large', kind: 'truncated' | 'overlap', text: string) => ({
    key: 'div:0',
    match: 'div:0',
    text,
    kind,
    by: 0,
    state,
    size,
  })
  const result = splitAccepted(
    [
      at('workspaces/phoneChat', 'large', 'truncated', 'Read notes.md'),
      at('workspaces/phoneChat', 'default', 'truncated', 'Read notes.md'),
      at('workspaces/phoneFork', 'large', 'truncated', 'Read notes.md'),
      at('workspaces/phoneChat', 'large', 'overlap', 'Read notes.md'),
      at('workspaces/phoneChat', 'large', 'truncated', 'Read other.md'),
    ],
    [cut],
  )
  assert.equal(result.accepted, 1)
  assert.deepEqual(
    result.open.map((p) => `${p.state} ${p.size} ${p.kind} ${p.text}`),
    [
      'workspaces/phoneChat default truncated Read notes.md',
      'workspaces/phoneFork large truncated Read notes.md',
      'workspaces/phoneChat large overlap Read notes.md',
      'workspaces/phoneChat large truncated Read other.md',
    ],
  )
  assert.deepEqual(result.unused, [])
})

void test('splitAccepted names an entry place that the app no longer cuts, but not one of a page --page leaves out', () => {
  const cut = {
    states: ['toolkit/skillFiles', 'workspaces/phoneChat'],
    sizes: ['default', 'large'],
    kind: 'truncated',
    text: 'chat-sourced-first-person/',
    reason: 'd-131: a file tree name may truncate',
  } as const
  const result = splitAccepted(
    [
      {
        key: 'div:0',
        match: 'div:0',
        text: 'chat-sourced-first-person/',
        kind: 'truncated',
        by: 0,
        state: 'toolkit/skillFiles',
        size: 'large',
      },
    ],
    [cut],
    'toolkit',
  )
  assert.equal(result.accepted, 1)
  assert.deepEqual(result.open, [])
  assert.deepEqual(result.unused, ['toolkit/skillFiles default truncated chat-sourced-first-person/'])
})

void test('a full run names an entry place of a state or a page that the app no longer has', () => {
  const cut = {
    states: ['toolkit/renamedState', 'removedPage/someState'],
    sizes: ['large'],
    kind: 'truncated',
    text: 'chat-sourced-first-person/',
    reason: 'd-131: a file tree name may truncate',
  } as const
  assert.deepEqual(splitAccepted([], [cut]).unused, [
    'removedPage/someState large truncated chat-sourced-first-person/',
    'toolkit/renamedState large truncated chat-sourced-first-person/',
  ])
})

void test('parseShard reads k/n with 1 <= k <= n, and nothing else', () => {
  assert.deepEqual(parseShard('2/4'), { index: 2, total: 4 })
  assert.deepEqual(parseShard('4/4'), { index: 4, total: 4 })
  for (const bad of ['0/4', '5/4', '2', '2/', 'a/4', '2/4/1', ' 2/4']) assert.equal(parseShard(bad), undefined, bad)
})

void test('shardOf gives each item to one shard, and the shards differ by one item at most', () => {
  const all = Array.from({ length: 10 }, (_, i) => i)
  const parts = [1, 2, 3, 4].map((index) => shardOf(all, { index, total: 4 }))
  assert.deepEqual(parts, [
    [0, 4, 8],
    [1, 5, 9],
    [2, 6],
    [3, 7],
  ])
  assert.deepEqual(
    parts.flat().sort((a, b) => a - b),
    all,
  )
})

const shardResult = (index: number, total: number, over: Partial<ShardResult> = {}): ShardResult => ({
  shard: { index, total },
  all: over.all ?? [],
  states: over.states ?? [],
  checked: over.checked ?? over.states?.length ?? 0,
  counts: over.counts ?? {},
  problems: over.problems ?? [],
  errors: over.errors ?? [],
})

const whole = ['inbox/chat', 'inbox/done', 'inbox/list', 'toolkit/map']

void test('mergeShards adds the counts, joins the problems and errors, and finds no error in a whole split', () => {
  const cut = {
    key: 'k',
    match: 'm',
    text: 'Retry',
    kind: 'clipped' as const,
    by: 3,
    state: 'inbox/list',
    size: 'large' as const,
  }
  const merged = mergeShards([
    shardResult(1, 2, {
      all: whole,
      states: ['inbox/list', 'inbox/chat'],
      counts: { inbox: { small: 1, default: 0, large: 1 } },
      problems: [cut],
    }),
    shardResult(2, 2, {
      all: whole,
      states: ['inbox/done', 'toolkit/map'],
      checked: 1,
      counts: { inbox: { small: 2, default: 1, large: 0 }, toolkit: { small: 0, default: 0, large: 0 } },
      errors: ['toolkit/map: no story'],
    }),
  ])
  assert.deepEqual(merged, {
    checked: 3,
    counts: { inbox: { small: 3, default: 1, large: 1 }, toolkit: { small: 0, default: 0, large: 0 } },
    problems: [cut],
    errors: ['toolkit/map: no story'],
  })
})

void test('mergeShards fails a missing or repeated shard, a lost or repeated state, a state the run does not have and shards that list different states', () => {
  const all = ['a/1', 'a/2', 'b/1']
  assert.deepEqual(mergeShards([]).errors, ['no shard results'])
  assert.deepEqual(
    mergeShards([
      shardResult(1, 3, { all, states: ['a/1', 'a/2'] }),
      shardResult(1, 3, { all, states: ['a/2', 'c/1'] }),
    ]).errors,
    [
      'shard 1/3: repeated',
      'shard 2/3: missing',
      'shard 3/3: missing',
      'b/1: no shard ran it',
      'a/2: 2 shards ran it',
      'c/1: not a state of this run',
    ],
  )
  assert.deepEqual(
    mergeShards([shardResult(1, 2, { all, states: ['a/1'] }), shardResult(2, 3, { all, states: ['a/2', 'b/1'] })])
      .errors,
    ['the shards split the run in different ways: 2, 3'],
  )
  assert.deepEqual(
    mergeShards([
      shardResult(1, 2, { all, states: ['a/1', 'b/1'] }),
      shardResult(2, 2, { all: ['a/1', 'a/2'], states: ['a/2'] }),
    ]).errors,
    ['the shards list different states'],
  )
})

void test('verdictOf passes only with a checked state and no open cut, unused entry or error', () => {
  const cut = {
    key: 'k',
    match: 'm',
    text: 'Retry',
    kind: 'clipped' as const,
    by: 3,
    state: 'inbox/list',
    size: 'large' as const,
  }
  const run = { checked: 1, counts: {}, problems: [cut], errors: [] }
  const accepts = [
    { states: ['inbox/list'], sizes: ['large' as const], kind: 'clipped' as const, text: 'Retry', reason: 'd-131' },
  ]
  assert.equal(verdictOf(run, accepts).ok, true)
  assert.deepEqual(verdictOf(run, []).problems, [cut])
  assert.equal(verdictOf(run, []).ok, false)
  assert.equal(verdictOf({ ...run, problems: [] }, accepts).ok, false)
  assert.equal(verdictOf({ ...run, errors: ['x'] }, accepts).ok, false)
  assert.equal(verdictOf({ ...run, checked: 0 }, accepts).ok, false)
})
