// Tests for reviewSeal.ts on a scratch git repository: a committed
// reviewer record passes only while the hash of its inputs is current and
// the record is the one the review saved. Run with `pnpm test:scripts`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { z } from 'zod'
import { join } from 'node:path'
import {
  canonicalJson,
  checkReviews,
  checkSeal,
  importSpecifiers,
  typeOnlySpecifiers,
  inputsDigest,
  referenceDigest,
  resolveImport,
  reviewInputs,
  resealLoadLimit,
  resealRunProblem,
  resealUnchanged,
  reviewRunProblem,
  sealedReviewGate,
  sealedReviewText,
  sealReview,
} from './reviewSeal.ts'
import { frameGraphProblems, storyEdges } from './sealGraph.ts'
import { referencesDir, repoRoot } from './references.ts'

const record = (findings: { priority: string }[] = []) => ({
  verdict: findings.length > 0 ? 'differences' : 'match',
  viewport: '1512x982 desktop',
  findings: findings.map((f, i) => ({ id: `F${String(i + 1)}`, kind: 'colour', region: 'mode switch', ...f })),
})

/** A scratch repo with the Settings D01 reference, a state that lists it and a pinned library. */
function scratch(t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), 'review-seal-'))
  t.after(() => {
    rmSync(root, { recursive: true, force: true })
  })
  cpSync(join(referencesDir, 'settings', 'D01'), join(root, 'references', 'settings', 'D01'), { recursive: true })
  // The reference only: each test seals its own record, so the committed review.json of D01 is not part of it.
  rmSync(join(root, 'references', 'settings', 'D01', 'review.json'), { force: true })
  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  write('pnpm-workspace.yaml', 'catalog:\n  "@eshelton328/component-library-1701": 1.0.0-beta.105\n')
  write('web/src/pages/settings/states/desktopDark.ts', "export const desktopDark = { id: 'D1' }\n")
  write(
    'web/src/pages/settings/screens/SettingsScreen.stories.tsx',
    "import { Frame } from '../../../blocks/Frame.tsx'\nexport const DesktopDark = { render: Frame }\n",
  )
  write(
    'web/src/blocks/Frame.tsx',
    "import { rail } from '../app/rail.js'\nimport '@bridge/shared'\nexport const Frame = rail\n",
  )
  write('web/src/app/rail.ts', 'export const rail = 1\n')
  write('web/src/blocks/Unused.tsx', 'export const Unused = 1\n')
  write('shared/src/index.ts', 'export const shared = 1\n')
  write('web/.storybook/preview.ts', 'export default {}\n')
  write('web/panda.config.ts', "export default { designSystem: 'library' }\n")
  write('web/vite.config.ts', 'export default {}\n')
  write('web/postcss.config.js', 'export default {}\n')
  write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n")
  execFileSync('git', ['init', '-q'], { cwd: root })
  /** Seals `rec` against the inputs as they are now and saves it as review.json. */
  const seal = (rec: unknown) => {
    const inputs = reviewInputs(root, 'settings', 'D01')
    const sealed = sealReview('D01', inputsDigest(inputs.files, inputs.library), inputs.library, rec)
    write('references/settings/D01/review.json', `${JSON.stringify(sealed, null, 2)}\n`)
    return sealed
  }
  const result = () => checkReviews(root)
  return { root, write, seal, result }
}

void test('a matching record passes', (t) => {
  const s = scratch(t)
  s.seal(record([{ priority: 'P3' }]))
  assert.deepEqual(
    s.result().map((r) => [r.frame, r.ok, r.problem]),
    [['settings/D01', true, null]],
  )
})

void test('a built frame with no record fails, and an unbuilt frame needs none', (t) => {
  const s = scratch(t)
  assert.equal(s.result()[0]?.problem, 'missing')
  rmSync(join(s.root, 'web'), { recursive: true })
  assert.deepEqual(s.result(), [])
})

void test('an input change with a stale record fails', (t) => {
  for (const change of [
    (s: ReturnType<typeof scratch>) => {
      s.write(
        'web/src/pages/settings/states/desktopDark.ts',
        "export const desktopDark = { id: 'D1', mode: 'light' }\n",
      )
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('web/src/pages/settings/screens/SettingsScreen.stories.tsx', 'export const DesktopDark = { args: {} }\n')
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('web/src/blocks/Frame.tsx', 'export const Frame = 2\n')
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('web/src/app/rail.ts', 'export const rail = 2\n')
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('shared/src/index.ts', 'export const shared = 2\n')
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('web/.storybook/preview.ts', 'export default { tags: [] }\n')
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('web/panda.config.ts', "export default { designSystem: 'library', preflight: false }\n")
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('web/vite.config.ts', 'export default { base: "/x/" }\n')
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('web/postcss.config.js', 'export default { plugins: {} }\n')
    },
    (s: ReturnType<typeof scratch>) => {
      // A dependency version moves, such as the Geist font packages the preview imports.
      s.write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n# @fontsource-variable/geist 5.2.9\n")
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('references/settings/D01/note.txt', 'another note\n')
    },
    (s: ReturnType<typeof scratch>) => {
      s.write('pnpm-workspace.yaml', 'catalog:\n  "@eshelton328/component-library-1701": 1.0.0-beta.106\n')
    },
  ]) {
    const s = scratch(t)
    s.seal(record())
    assert.equal(s.result()[0]?.ok, true)
    change(s)
    assert.equal(s.result()[0]?.problem, 'stale', change.toString())
  }
})

void test('a change to a file no input imports keeps the record current', (t) => {
  const s = scratch(t)
  s.seal(record())
  s.write('web/src/blocks/Unused.tsx', 'export const Unused = 2\n')
  assert.equal(s.result()[0]?.ok, true)
})

void test('a change to another story file of the page keeps the record current (NCC-218)', (t) => {
  for (const other of [
    'web/src/pages/settings/blocks/Panel.stories.tsx',
    'web/src/pages/settings/screens/SettingsScreens.stories.tsx',
  ]) {
    const s = scratch(t)
    s.write(other, "import { rail } from '../../../app/rail.ts'\nexport const Other = { render: rail }\n")
    s.seal(record())
    s.write(other, 'export const Other = { args: {} }\n')
    assert.equal(s.result()[0]?.ok, true, other)
    assert.ok(!reviewInputs(s.root, 'settings', 'D01').files.some((f) => f.path === other), other)
  }
})

void test("the frame's own story file and what it imports stay inputs (NCC-218)", (t) => {
  const s = scratch(t)
  s.seal(record())
  assert.equal(
    reviewInputs(s.root, 'settings', 'D01').story,
    'web/src/pages/settings/screens/SettingsScreen.stories.tsx',
  )
  s.write('web/src/blocks/Frame.tsx', 'export const Frame = 3\n')
  assert.equal(s.result()[0]?.problem, 'stale')
})

void test('the export match finds a typed story and fails closed on a re-export (NCC-218)', (t) => {
  const typed = scratch(t)
  typed.write(
    'web/src/pages/settings/screens/SettingsScreen.stories.tsx',
    "import { Frame } from '../../../blocks/Frame.tsx'\nexport const DesktopDark: StoryObj = { render: Frame }\n",
  )
  assert.equal(
    reviewInputs(typed.root, 'settings', 'D01').story,
    'web/src/pages/settings/screens/SettingsScreen.stories.tsx',
  )
  const again = scratch(t)
  again.write(
    'web/src/pages/settings/screens/SettingsScreen.stories.tsx',
    "export { DesktopDark } from './Other.stories.tsx'\n",
  )
  assert.throws(() => reviewInputs(again.root, 'settings', 'D01'), /0 story files .* export DesktopDark/)
})

void test('the seal-graph check skips a PNG frame that no state lists (NCC-218)', (t) => {
  const s = scratch(t)
  const ref = join(s.root, 'references', 'settings', 'D01', 'reference.json')
  const unbuilt = JSON.stringify({
    ...z.record(z.string(), z.unknown()).parse(JSON.parse(readFileSync(ref, 'utf8'))),
    frameId: 'D03',
    code: 'D3',
  })
  cpSync(join(s.root, 'references', 'settings', 'D01'), join(s.root, 'references', 'settings', 'D03'), {
    recursive: true,
  })
  s.write('references/settings/D03/reference.json', unbuilt)
  const inputs = reviewInputs(s.root, 'settings', 'D01').files.map((f) => f.path)
  const known = new Set(inputs)
  const stories = './src/pages/settings/screens/SettingsScreen.stories.tsx'
  const edges = storyEdges({
    modules: [
      { id: stories, reasons: [{ moduleName: '/virtual:/stories.js' }] },
      { id: './src/blocks/Frame.tsx', reasons: [{ moduleName: stories }] },
    ],
  })
  assert.deepEqual(frameGraphProblems(edges, s.root, known), { checked: 1, failed: [] })
})

/** Seals `rec` with the render the reviewer read, as a passing --review run does, and gives a reseal of it. */
function rendered(t: { after: (fn: () => void) => void }) {
  const s = scratch(t)
  const file = join(s.root, 'references', 'settings', 'D01', 'review.json')
  const sealWith = (rec: unknown, render: Buffer) => {
    const inputs = reviewInputs(s.root, 'settings', 'D01')
    const sealed = sealReview('D01', inputsDigest(inputs.files, inputs.library), inputs.library, rec, {
      render,
      reference: referenceDigest(inputs.files, 'settings', 'D01'),
    })
    s.write('references/settings/D01/review.json', `${JSON.stringify(sealed, null, 2)}\n`)
    return sealed
  }
  const reseal = (render: Buffer) => {
    const inputs = reviewInputs(s.root, 'settings', 'D01')
    const result = resealUnchanged(
      JSON.parse(readFileSync(file, 'utf8')),
      'D01',
      inputsDigest(inputs.files, inputs.library),
      inputs.library,
      render,
      referenceDigest(inputs.files, 'settings', 'D01'),
    )
    if (result.ok && result.sealed !== undefined)
      s.write('references/settings/D01/review.json', `${JSON.stringify(result.sealed, null, 2)}\n`)
    return result
  }
  return { ...s, file, sealWith, reseal }
}
const pngA = Buffer.from('render A')
// One byte differs, as NCC-177's second image of a frame does.
const pngB = Buffer.from('render B')

void test('a reseal is refused when the render differs in any byte, and the frame stays stale (NCC-218)', (t) => {
  const s = rendered(t)
  s.sealWith(record(), pngA)
  s.write('web/src/blocks/Frame.tsx', 'export const Frame = 2\n')
  const result = s.reseal(pngB)
  assert.equal(result.ok, false)
  assert.match(result.detail, /render differs/)
  assert.equal(s.result()[0]?.problem, 'stale')
})

void test('a reseal moves the seal to the new inputs when the render is the same, and keeps the record (NCC-218)', (t) => {
  const s = rendered(t)
  const before = s.sealWith(record([{ priority: 'P3' }]), pngA)
  s.write('web/src/blocks/Frame.tsx', 'export const Frame = 2\n')
  assert.equal(s.result()[0]?.problem, 'stale')
  const result = s.reseal(Buffer.from('render A'))
  assert.equal(result.ok, true)
  assert.equal(s.result()[0]?.ok, true)
  const after = z
    .object({ inputs: z.string(), record: z.unknown(), recordSha256: z.string(), renderSha256: z.string() })
    .parse(JSON.parse(readFileSync(s.file, 'utf8')))
  assert.notEqual(after.inputs, before.inputs)
  assert.deepEqual(
    [after.record, after.recordSha256, after.renderSha256],
    [before.record, before.recordSha256, before.renderSha256],
  )
  // A current seal needs no reseal and is left as it is.
  assert.deepEqual(s.reseal(pngA), { ok: true, sealed: undefined, detail: 'the seal is current' })
})

void test('a reseal is refused when the reference changed, even with the same render (NCC-218)', (t) => {
  for (const change of [
    'references/settings/D01/frame.png',
    'references/settings/D01/note.txt',
    'references/settings/D01/exceptions.json',
    'references/settings/D01/deviations.md',
  ]) {
    const s = rendered(t)
    s.sealWith(record(), pngA)
    s.write(change, '{"changed": true}\n')
    assert.equal(s.result()[0]?.problem, 'stale', change)
    const result = s.reseal(pngA)
    assert.equal(result.ok, false, change)
    assert.match(result.detail, /reference changed/, change)
    assert.equal(s.result()[0]?.problem, 'stale', change)
  }
})

void test('an edited render hash fails as an edited record (NCC-218)', (t) => {
  const s = rendered(t)
  const sealed = s.sealWith(record(), pngA)
  assert.equal(s.result()[0]?.ok, true)
  s.write(
    'references/settings/D01/review.json',
    `${JSON.stringify({ ...sealed, renderSha256: createHash('sha256').update(pngB).digest('hex') }, null, 2)}\n`,
  )
  assert.equal(s.result()[0]?.problem, 'edited')
  s.write('web/src/blocks/Frame.tsx', 'export const Frame = 2\n')
  assert.match(s.reseal(pngB).detail, /^edited/)
  s.write(
    'references/settings/D01/review.json',
    `${JSON.stringify({ ...sealed, referenceSha256: createHash('sha256').update('other').digest('hex') }, null, 2)}\n`,
  )
  assert.match(s.reseal(pngA).detail, /^edited/)
})

void test('a seal of the format before has no reseal and keeps the path of today (NCC-218)', (t) => {
  const s = rendered(t)
  s.seal(record())
  assert.equal(s.result()[0]?.ok, true)
  s.write('web/src/blocks/Frame.tsx', 'export const Frame = 2\n')
  const result = s.reseal(pngA)
  assert.equal(result.ok, false)
  assert.match(result.detail, /no render hash/)
  assert.equal(s.result()[0]?.problem, 'stale')
})

void test('a reseal never moves a seal whose record fails the reviewer gate (NCC-218)', (t) => {
  const s = rendered(t)
  s.sealWith(record([{ priority: 'P2' }]), pngA)
  s.write('web/src/blocks/Frame.tsx', 'export const Frame = 2\n')
  assert.equal(s.reseal(pngA).ok, false)
  assert.equal(s.result()[0]?.problem, 'stale')
})

void test('--reseal-unchanged refuses CI, --review, --sealed, --skip-build and a load of 12 or more (NCC-218)', () => {
  const run = { ci: false, load: 11.9, skipBuild: false, review: false, sealed: false }
  assert.equal(resealLoadLimit, 12)
  assert.equal(resealRunProblem(run), undefined)
  assert.match(resealRunProblem({ ...run, load: 12 }) ?? '', /load is 12\.0/)
  assert.match(resealRunProblem({ ...run, ci: true }) ?? '', /never runs in CI/)
  assert.match(resealRunProblem({ ...run, review: true }) ?? '', /neither --review nor --sealed/)
  assert.match(resealRunProblem({ ...run, sealed: true }) ?? '', /neither --review nor --sealed/)
  assert.match(resealRunProblem({ ...run, skipBuild: true }) ?? '', /without --skip-build/)
})

void test('a seal refuses a frame whose story no file or two files export (NCC-218)', (t) => {
  const two = scratch(t)
  two.write('web/src/pages/settings/screens/SettingsCopy.stories.tsx', 'export const DesktopDark = { args: {} }\n')
  assert.throws(() => reviewInputs(two.root, 'settings', 'D01'), /2 story files .* export DesktopDark/)
  const none = scratch(t)
  none.write('web/src/pages/settings/screens/SettingsScreen.stories.tsx', 'export const Other = { args: {} }\n')
  assert.throws(() => reviewInputs(none.root, 'settings', 'D01'), /0 story files .* export DesktopDark/)
})

void test('importSpecifiers and resolveImport follow every import form to a repository file', () => {
  assert.deepEqual(
    importSpecifiers(
      "import { a } from './a.ts'\nimport './b.css'\nexport { c } from '../c.js'\nconst d = import('./d.tsx')\nimport type { E } from '@bridge/contract'\nimport x from 'react'\n",
    ),
    ['./a.ts', './b.css', '../c.js', './d.tsx', '@bridge/contract', 'react'],
  )
  const known = new Set(['web/src/c.ts', 'web/src/x/a.ts', 'contract/src/index.ts', 'web/src/x/dir/index.ts'])
  assert.equal(resolveImport('web/src/x/y.tsx', '../c.js', known), 'web/src/c.ts')
  assert.equal(resolveImport('web/src/x/y.tsx', './a.ts', known), 'web/src/x/a.ts')
  assert.equal(resolveImport('web/src/x/y.tsx', './dir', known), 'web/src/x/dir/index.ts')
  assert.equal(resolveImport('web/src/x/y.tsx', '@bridge/contract', known), 'contract/src/index.ts')
  assert.equal(resolveImport('web/src/x/y.tsx', 'react', known), undefined)
  assert.equal(resolveImport('web/src/x/y.tsx', '../../styled-system/css/index.js', known), undefined)
})

void test('typeOnlySpecifiers names a specifier only whole type-only statements import', () => {
  const source = [
    "import type { A } from './a.ts'",
    "import type {\n  B,\n  C,\n} from './b.ts'",
    "export type { D } from './d.ts'",
    "import type E from './e.ts'",
    "import type * as F from './f.ts'",
    "import { type G, g } from './g.ts'",
    "import type { H } from './h.ts'",
    "import { h } from './h.ts'",
    "import type { I } from './i.ts'",
    "const i = import('./i.ts')",
  ].join('\n')
  assert.deepEqual([...typeOnlySpecifiers(source)].sort(), ['./a.ts', './b.ts', './d.ts', './e.ts', './f.ts'])
})

void test('a server file that only a type-only statement names is not an input; a value or inline-type import is', (t) => {
  const s = scratch(t)
  s.write('web/src/app/rail.ts', "import { api } from '../lib/api.ts'\nexport const rail = api\n")
  s.write(
    'web/src/lib/api.ts',
    "import type { Page } from './page.ts'\nimport { hc } from '@bridge/server/client'\nexport const api: Page = hc\n",
  )
  s.write('web/src/lib/page.ts', 'export type Page = number\n')
  s.write('server/src/client.ts', "import type { AppType } from './app.ts'\nexport const hc: AppType = 1\n")
  s.write('server/src/app.ts', "import { db } from './db.ts'\nexport type AppType = number\nexport const app = db\n")
  s.write('server/src/db.ts', 'export const db = 1\n')
  const paths = () => reviewInputs(s.root, 'settings', 'D01').files.map((f) => f.path)
  // client.ts stays an input (a value import names it); a type-only web file too, as only server files are skipped.
  assert.ok(paths().includes('server/src/client.ts'))
  assert.ok(paths().includes('web/src/lib/page.ts'))
  assert.ok(!paths().includes('server/src/app.ts'))
  assert.ok(!paths().includes('server/src/db.ts'))
  s.seal(record())
  s.write('server/src/app.ts', "import { db } from './db.ts'\nexport type AppType = string\nexport const app = db\n")
  assert.equal(s.result()[0]?.ok, true)
  // An inline-type import is a value import: app.ts and what it imports are inputs again.
  s.write('server/src/client.ts', "import { type AppType } from './app.ts'\nexport const hc: AppType = 1\n")
  assert.ok(paths().includes('server/src/app.ts'))
  assert.ok(paths().includes('server/src/db.ts'))
  // A planted runtime import from server/src is an input, and a change to it makes the record stale.
  s.write(
    'server/src/client.ts',
    "import type { AppType } from './app.ts'\nimport { app } from './app.ts'\nexport const hc: AppType = app\n",
  )
  assert.ok(paths().includes('server/src/app.ts'))
  assert.equal(s.result()[0]?.ok, false)
})

void test('resolveImport follows each workspace subpath to its file and throws on an unknown one', () => {
  const known = new Set(['contract/src/index.ts', 'server/src/client.ts'])
  assert.equal(resolveImport('web/src/lib/api.ts', '@bridge/server/client', known), 'server/src/client.ts')
  assert.throws(
    () => resolveImport('web/src/lib/x.ts', '@bridge/contract/inbox', known),
    /web\/src\/lib\/x\.ts imports @bridge\/contract\/inbox/,
  )
})

void test('a planted edit to the record or its hashes fails', (t) => {
  const s = scratch(t)
  const sealed = s.seal(record())
  const file = 'references/settings/D01/review.json'
  const plant = (value: unknown) => {
    s.write(file, JSON.stringify(value))
  }
  plant({ ...sealed, inputs: '0'.repeat(64) })
  assert.equal(s.result()[0]?.problem, 'stale')
  plant({ ...sealed, recordSha256: 'f'.repeat(64) })
  assert.equal(s.result()[0]?.problem, 'edited')
  // A P1 finding edited out of a record the review saved.
  const failing = s.seal(record([{ priority: 'P1' }]))
  plant({ ...failing, record: record() })
  assert.equal(s.result()[0]?.problem, 'edited')
  plant({ ...sealed, frameId: 'D02' })
  assert.equal(s.result()[0]?.problem, 'otherFrame')
  s.write(file, '{')
  assert.equal(s.result()[0]?.problem, 'invalid')
})

void test('a record with a P1 or P2 finding or an unreviewable verdict fails even when sealed', (t) => {
  for (const priority of ['P1', 'P2']) {
    const s = scratch(t)
    s.seal(record([{ priority }]))
    assert.equal(s.result()[0]?.problem, 'gate')
  }
  const s = scratch(t)
  s.seal({ ...record(), verdict: 'unreviewable' })
  assert.equal(s.result()[0]?.problem, 'gate')
})

void test('the inputs hash ignores key order in the record and file order', () => {
  assert.equal(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] }), '{"a":[{"c":3,"d":2}],"b":1}')
  const files = [
    { path: 'b', sha256: '1' },
    { path: 'a', sha256: '2' },
  ]
  assert.equal(inputsDigest(files, 'x'), inputsDigest([...files].reverse(), 'x'))
  assert.notEqual(inputsDigest(files, 'x'), inputsDigest(files, 'y'))
  assert.equal(checkSeal({}, 'D01', '0'.repeat(64)).problem, 'invalid')
})

void test('a --review run names one frame and builds Storybook, so it never seals an old render', () => {
  assert.equal(reviewRunProblem(1, false), undefined)
  assert.match(reviewRunProblem(1, true) ?? '', /without --skip-build/)
  assert.match(reviewRunProblem(0, false) ?? '', /one frame id/)
  assert.match(reviewRunProblem(2, false) ?? '', /one frame id/)
})

void test('--sealed takes a current committed record as the reviewer gate', (t) => {
  const s = scratch(t)
  const gate = () => sealedReviewGate(s.root, 'settings', 'D01')
  assert.deepEqual([gate().ok, gate().problem], [false, 'noReview'])
  s.seal(record([{ priority: 'P3' }]))
  assert.deepEqual([gate().ok, gate().problem], [true, null])
  // A source change after the review makes the record stale.
  s.write('web/src/app/rail.ts', 'export const rail = 2\n')
  assert.deepEqual([gate().ok, gate().problem], [false, 'seal'])
  assert.match(gate().detail, /^stale:/)
  // A record with a P2 finding fails, also when it is current.
  s.seal(record([{ priority: 'P2' }]))
  assert.deepEqual([gate().ok, gate().problem], [false, 'seal'])
  assert.match(gate().detail, /^gate:/)
  s.write('references/settings/D01/review.json', '{')
  assert.match(gate().detail, /^invalid:/)
})

void test('the seal step writes the record as biome formats it, a short array on one line (NCC-183)', () => {
  // T10b's record has a one-item limits list, which JSON.stringify puts on three lines.
  const committed = readFileSync(join(referencesDir, 'projects', 'T10b', 'review.json'), 'utf8')
  const record: unknown = JSON.parse(committed)
  assert.notEqual(`${JSON.stringify(record, null, 2)}\n`, committed)
  assert.equal(sealedReviewText(repoRoot, record), committed)
})
