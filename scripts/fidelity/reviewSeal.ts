// The committed reviewer record of a PNG frame (d-119). CI cannot run the
// fidelity-reviewer agent, so a passing `pnpm fidelity <page> <frameId>
// --review <file>` saves the agent's record beside the reference as
// review.json, sealed with a hash of what the review saw: the frame's
// reference files, its state, the story file that renders it, every repository file
// they import (the app frame and shared blocks too) and the library
// version. `pnpm
// check:reviews` (CI) recomputes the hash and fails a built PNG frame whose
// record is missing, stale, edited by hand or holds a P1 or P2 finding, so
// any change to those inputs needs a fresh review.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, posix } from 'node:path'
import { z } from 'zod'
import { parseReview, pngReviewGate, type ReviewGate } from './pngReview.ts'
import { frameKind, parsePngRef } from './references.ts'
import { stateForFrame } from './storyServer.ts'

/**
 * The text of a sealed record as `pnpm format:check` wants it. `JSON.stringify` puts each item of a short array on its
 * own line and biome joins them, so the record goes through the repository's own biome (NCC-183).
 */
export function sealedReviewText(root: string, record: unknown): string {
  return execFileSync(join(root, 'node_modules', '.bin', 'biome'), ['format', `--stdin-file-path=${reviewFileName}`], {
    cwd: root,
    input: `${JSON.stringify(record, null, 2)}\n`,
    encoding: 'utf8',
  })
}

/** The name of the sealed record in a frame folder. */
export const reviewFileName = 'review.json'

const hex64 = z.string().regex(/^[0-9a-f]{64}$/, 'must be a sha256 in hex')

const sealedReview = z.strictObject({
  frameId: z.string(),
  /** inputsDigest of the review's inputs when it was saved. */
  inputs: hex64,
  /** The library version the inputs hash holds, for a reader. */
  library: z.string(),
  /**
   * sha256 of the record's canonical JSON; with `renderSha256`, of `{ record, renderSha256 }`, so a hand edit of the
   * render hash fails as an edited record.
   */
  recordSha256: hex64,
  /**
   * sha256 of the render PNG the reviewer read, which only the `--review` seal step writes (NCC-218). A seal without
   * it (the format before) is never resealed: any input change needs a new review.
   */
  renderSha256: hex64.optional(),
  /**
   * inputsDigest of the frame's reference files (its folder, without review.json) when the reviewer read the render,
   * written with `renderSha256`: a reseal needs the same reference, as the review compared the render with it.
   */
  referenceSha256: hex64.optional(),
  /** The fidelity-reviewer agent's record, as it returned it. */
  record: z.unknown(),
})
export type SealedReview = z.infer<typeof sealedReview>

export type InputFile = { readonly path: string; readonly sha256: string }

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

/** JSON with each object's keys sorted, so equal records hash the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (typeof value === 'object' && value !== null)
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
      .join(',')}}`
  return JSON.stringify(value)
}

/** The hash of a review's inputs: each file's path and content hash, in path order, and the library version. */
export function inputsDigest(files: readonly InputFile[], library: string): string {
  const lines = [...files]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((f) => `${f.path}\t${f.sha256}`)
  return sha256(`${lines.join('\n')}\nlibrary\t${library}\n`)
}

/** The library version pinned in the catalog of pnpm-workspace.yaml. */
function libraryVersion(workspaceYaml: string): string {
  const m = /^\s*"@eshelton328\/component-library-1701":\s*(\S+)\s*$/m.exec(workspaceYaml)
  if (m?.[1] === undefined)
    throw new Error('pnpm-workspace.yaml pins no @eshelton328/component-library-1701 in its catalog')
  return m[1]
}

/** The build files every story depends on, outside the import walk. */
const buildInputs: ReadonlySet<string> = new Set([
  'web/panda.config.ts',
  'web/vite.config.ts',
  'web/postcss.config.js',
  'pnpm-lock.yaml',
])

/**
 * The workspace packages and subpaths web imports by name, as their entry
 * file. A `@bridge/` specifier that is not here makes the walk throw, so
 * a new subpath can never drop an input from the hash.
 */
const packageEntries: Record<string, string> = {
  '@bridge/shared': 'shared/src/index.ts',
  '@bridge/contract': 'contract/src/index.ts',
  '@bridge/server/client': 'server/src/client.ts',
}

/**
 * A whole type-only statement: `import type … from '…'` or `export type … from '…'`, with a default, a named list
 * (one or more lines) or a namespace. TypeScript erases it; an inline `import { type A, b }` is a value import.
 */
const typeOnlyStatement =
  /^[ \t]*(?:import|export)[ \t]+type[ \t]+(?:\{[^}]*\}|\*(?:[ \t]+as[ \t]+[\w$]+)?|[\w$]+)\s*from\s*['"]([^'"]+)['"]/gm

/** Every module specifier in a source file: static and dynamic imports, side-effect imports and re-exports. */
export function importSpecifiers(source: string): string[] {
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm
  return [...source.matchAll(re)].flatMap((m) => (m[1] === undefined ? [] : [m[1]]))
}

/**
 * The specifiers of a source file that only whole type-only statements name: no value import, re-export or dynamic
 * import of the same specifier. The build erases them.
 */
export function typeOnlySpecifiers(source: string): Set<string> {
  const types = [...source.matchAll(typeOnlyStatement)].flatMap((m) => (m[1] === undefined ? [] : [m[1]]))
  const values = new Set(importSpecifiers(source.replace(typeOnlyStatement, '')))
  return new Set(types.filter((spec) => !values.has(spec)))
}

/**
 * The repository path a specifier of `from` names, when it is one of
 * `known` (files git tracks or would track): a relative path or a
 * workspace package. A package from node_modules gives undefined; the
 * library's version stands for it.
 */
export function resolveImport(from: string, spec: string, known: ReadonlySet<string>): string | undefined {
  const entry = packageEntries[spec]
  if (entry !== undefined) return known.has(entry) ? entry : undefined
  if (spec.startsWith('@bridge/'))
    throw new Error(`${from} imports ${spec}, which the review seal does not know: add it to packageEntries`)
  if (!spec.startsWith('.')) return undefined
  const base = posix.normalize(posix.join(posix.dirname(from), spec))
  const stem = base.replace(/\.js$/, '')
  return [base, `${stem}.ts`, `${stem}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((c) => known.has(c))
}

/**
 * The one story file of `page` that renders `state`, as the fidelity tools
 * pick it (`storyForState`): a `*.stories.tsx` file in the page's
 * `screens/` folder that exports the story named after the state. Storybook
 * loads only that story file for the frame's render, so it is the frame's one
 * story root (NCC-218). Throws when no file or more than one exports it, so a
 * seal never roots in the wrong file.
 */
function frameStoryFile(root: string, page: string, state: string, known: ReadonlySet<string>): string {
  const exportName = state.charAt(0).toUpperCase() + state.slice(1)
  const exported = new RegExp(`^export const ${exportName}\\b`, 'm')
  const folder = `web/src/pages/${page}/screens/`
  const files = [...known]
    .filter((p) => p.startsWith(folder) && p.endsWith('.stories.tsx'))
    .filter((p) => exported.test(readFileSync(join(root, p), 'utf8')))
  const [file, ...more] = files
  if (file === undefined || more.length > 0)
    throw new Error(`${String(files.length)} story files in ${folder} export ${exportName}; the seal needs exactly one`)
  return file
}

/**
 * The inputs of a PNG frame's review in `root`: the frame's reference
 * files (not the sealed record itself); the state file that lists the
 * frame, the story file that renders it (`frameStoryFile`), Storybook's own config (its preview draws
 * every story), the build configs (Panda, Vite, PostCSS) and the lockfile, and every repository file they import, transitively
 * (web/src, shared, contract; not generated or ignored files); and the
 * library version.
 */
export function reviewInputs(
  root: string,
  page: string,
  frameId: string,
): { files: InputFile[]; library: string; story: string } {
  const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: root,
    encoding: 'utf8',
  })
  // Listed by git but deleted in the work tree: not an input any more.
  const known = new Set(listed.split('\0').filter((p) => p !== '' && existsSync(join(root, p))))
  const frameFolder = `references/${page}/${frameId}/`
  const own = `${frameFolder}${reviewFileName}`
  const pageFolder = `web/src/pages/${page}/`
  const ref = parsePngRef(JSON.parse(readFileSync(join(root, frameFolder, 'reference.json'), 'utf8')), frameFolder)
  const state = stateForFrame(page, ref.code, join(root, 'web', 'src', 'pages'))
  if (state === undefined) throw new Error(`no state file of ${page} lists ${ref.code}`)
  const story = frameStoryFile(root, page, state, known)
  const roots = [...known].filter(
    (p) =>
      (p.startsWith(frameFolder) && p !== own) ||
      p === `${pageFolder}states/${state}.ts` ||
      p === story ||
      /^web\/\.storybook\/[^/]+\.tsx?$/.test(p) ||
      // Panda's config decides the generated CSS (styled-system/, not hashed) that every story draws with;
      // Vite's and PostCSS's configs build it, and the lockfile pins every package a story loads (fonts included).
      buildInputs.has(p),
  )
  const seen = new Set<string>()
  const queue = [...roots]
  for (let path = queue.pop(); path !== undefined; path = queue.pop()) {
    if (seen.has(path)) continue
    seen.add(path)
    if (!/\.(ts|tsx)$/.test(path)) continue
    const source = readFileSync(join(root, path), 'utf8')
    const typeOnly = typeOnlySpecifiers(source)
    for (const spec of importSpecifiers(source)) {
      const next = resolveImport(path, spec, known)
      // A server file that only a type-only statement names cannot change a render: client.ts's
      // `import type { AppType } from './app.ts'` named 43 server files that no story loads.
      if (next === undefined || seen.has(next) || (typeOnly.has(spec) && next.startsWith('server/src/'))) continue
      queue.push(next)
    }
  }
  const files = [...seen].map((path) => ({ path, sha256: sha256(readFileSync(join(root, path))) }))
  return { files, library: libraryVersion(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')), story }
}

/**
 * Why a `--review` run cannot seal a record, or undefined when it can. A
 * record is for one frame's render, so the run names one frame. It must
 * build Storybook: with `--skip-build`, a Storybook built before a source
 * change would match the render the reviewer saw, and the seal would
 * take the new source's hash for an old render.
 */
export function reviewRunProblem(frames: number, skipBuild: boolean): string | undefined {
  if (frames !== 1) return '--review <file> takes one frame id: pnpm fidelity <page> <frameId> --review <file>'
  if (skipBuild)
    return '--review builds Storybook from the current source before it seals the record; run it without --skip-build'
  return undefined
}

/** The record hash of a seal: of the record alone, or with the render and reference hashes when the seal has them. */
const recordDigest = (record: unknown, renderSha256: string | undefined, referenceSha256: string | undefined) =>
  sha256(
    canonicalJson(
      renderSha256 === undefined && referenceSha256 === undefined ? record : { record, renderSha256, referenceSha256 },
    ),
  )

/** The hash of the frame's reference files among `files` (its folder under references/, review.json is no input). */
export function referenceDigest(files: readonly InputFile[], page: string, frameId: string): string {
  const folder = `references/${page}/${frameId}/`
  return inputsDigest(
    files.filter((f) => f.path.startsWith(folder)),
    '',
  )
}

/**
 * The sealed record of a passing review of `frameId` whose inputs hash to `inputs`. `reviewed` is the exact PNG the
 * reviewer read and the `referenceDigest` of what it was compared with; their hashes let `--reseal-unchanged` move the
 * seal to new inputs only while the render and the reference stay the same.
 */
export function sealReview(
  frameId: string,
  inputs: string,
  library: string,
  record: unknown,
  reviewed?: { render: Buffer; reference: string },
): SealedReview {
  if (reviewed === undefined)
    return { frameId, inputs, library, recordSha256: recordDigest(record, undefined, undefined), record }
  const renderSha256 = sha256(reviewed.render)
  const referenceSha256 = reviewed.reference
  return {
    frameId,
    inputs,
    library,
    recordSha256: recordDigest(record, renderSha256, referenceSha256),
    renderSha256,
    referenceSha256,
    record,
  }
}

/** The 1-minute load at which `--reseal-unchanged` refuses to render: a loaded machine draws a frame differently. */
export const resealLoadLimit = 12

/**
 * Why a `--reseal-unchanged` run cannot start, or undefined when it can. CI never reseals; the run builds Storybook
 * from the current source, seals no new record (not with `--review` or `--sealed`) and needs a 1-minute load under
 * `resealLoadLimit`.
 */
export function resealRunProblem(run: {
  ci: boolean
  load: number
  skipBuild: boolean
  review: boolean
  sealed: boolean
}): string | undefined {
  if (run.ci) return '--reseal-unchanged never runs in CI: CI only checks seals'
  if (run.review || run.sealed) return '--reseal-unchanged goes with neither --review nor --sealed'
  if (run.skipBuild) return '--reseal-unchanged builds Storybook from the current source; run it without --skip-build'
  if (run.load >= resealLoadLimit)
    return `the 1-minute load is ${run.load.toFixed(1)}; --reseal-unchanged renders only under ${String(resealLoadLimit)}`
  return undefined
}

export type Reseal = { ok: true; sealed: SealedReview | undefined; detail: string } | { ok: false; detail: string }

/**
 * Moves a stale seal of `frameId` to the inputs `inputs` (`library`) when `render`, the frame's render from those
 * inputs, is byte for byte the PNG the reviewer read and `reference`, the frame's `referenceDigest` now, is the one it
 * was compared with. The record and its hashes stay as the review saved them. A current seal needs nothing (`sealed`
 * undefined). A seal without the render and reference hashes, an edited or failing record, a changed reference and a
 * render that differs in any byte are refused: the frame needs a new review.
 */
export function resealUnchanged(
  data: unknown,
  frameId: string,
  inputs: string,
  library: string,
  render: Buffer,
  reference: string,
): Reseal {
  const now = checkSeal(data, frameId, inputs)
  if (now.ok) return { ok: true, sealed: undefined, detail: 'the seal is current' }
  if (now.problem !== 'stale') return { ok: false, detail: `${now.problem ?? 'seal'}: ${now.detail}` }
  const sealed = sealedReview.parse(data)
  const before = checkSeal(sealed, frameId, sealed.inputs)
  if (!before.ok) return { ok: false, detail: `${before.problem ?? 'seal'}: ${before.detail}` }
  if (sealed.renderSha256 === undefined || sealed.referenceSha256 === undefined)
    return { ok: false, detail: 'the seal has no render hash (the format before NCC-218): review the frame again' }
  if (reference !== sealed.referenceSha256)
    return { ok: false, detail: 'the reference changed since the review: review the frame again' }
  if (sha256(render) !== sealed.renderSha256)
    return { ok: false, detail: 'the render differs from the one the reviewer read: review the frame again' }
  return {
    ok: true,
    sealed: { ...sealed, inputs, library },
    detail: 'resealed: the render is the one the reviewer read',
  }
}

export type SealCheck = {
  ok: boolean
  problem: 'missing' | 'invalid' | 'otherFrame' | 'edited' | 'stale' | 'gate' | null
  detail: string
}

/**
 * Checks a parsed review.json of `frameId` against the hash of its inputs
 * now: it must be this frame's, its record unedited, its inputs hash the
 * current one, and its record must pass the reviewer gate (no P1 or P2
 * finding, not unreviewable).
 */
export function checkSeal(data: unknown, frameId: string, inputs: string): SealCheck {
  const parsed = sealedReview.safeParse(data)
  if (!parsed.success) return { ok: false, problem: 'invalid', detail: z.prettifyError(parsed.error) }
  const sealed = parsed.data
  if (sealed.frameId !== frameId)
    return { ok: false, problem: 'otherFrame', detail: `the record is for ${sealed.frameId}, not ${frameId}` }
  if (recordDigest(sealed.record, sealed.renderSha256, sealed.referenceSha256) !== sealed.recordSha256)
    return { ok: false, problem: 'edited', detail: 'the record differs from the one the review saved' }
  if (sealed.inputs !== inputs)
    return {
      ok: false,
      problem: 'stale',
      detail: 'the reference, the page source or the library changed since the review; review the frame again',
    }
  let gate
  try {
    gate = pngReviewGate(parseReview(sealed.record, `${frameId}/${reviewFileName}`), true)
  } catch (error) {
    return { ok: false, problem: 'invalid', detail: error instanceof Error ? error.message : String(error) }
  }
  return gate.ok
    ? { ok: true, problem: null, detail: gate.detail }
    : { ok: false, problem: 'gate', detail: gate.detail }
}

/**
 * The reviewer's gate of a PNG frame from its committed review.json, for
 * a run that cannot have the reviewer (`pnpm fidelity <page> --sealed`,
 * CI). The sealed record must pass checkSeal against the hash of the
 * frame's inputs now, so the render it saw is the one these inputs build;
 * a missing, stale, edited or failing record fails the frame.
 */
export function sealedReviewGate(root: string, page: string, frameId: string): ReviewGate {
  const file = join(root, 'references', page, frameId, reviewFileName)
  if (!existsSync(file))
    return {
      ok: false,
      problem: 'noReview',
      blocking: [],
      detail: `no ${reviewFileName}: seal a review with pnpm fidelity ${page} ${frameId} --review <file>`,
    }
  const inputs = reviewInputs(root, page, frameId)
  let data: unknown
  try {
    data = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    return {
      ok: false,
      problem: 'seal',
      blocking: [],
      detail: `invalid: ${error instanceof Error ? error.message : String(error)}`,
    }
  }
  const seal = checkSeal(data, frameId, inputsDigest(inputs.files, inputs.library))
  return seal.ok
    ? { ok: true, problem: null, blocking: [], detail: `sealed review: ${seal.detail}` }
    : { ok: false, problem: 'seal', blocking: [], detail: `${seal.problem ?? 'seal'}: ${seal.detail}` }
}

export type FrameSeal = SealCheck & { frame: string }

/**
 * Checks the sealed record of every PNG frame under `root`/references: a
 * frame that a state file lists (built) needs a current one, and a record
 * that exists is checked whether or not its frame is built.
 */
export function checkReviews(root: string): FrameSeal[] {
  const refs = join(root, 'references')
  const pages = existsSync(refs) ? readdirSync(refs, { withFileTypes: true }).filter((d) => d.isDirectory()) : []
  return pages.flatMap(({ name: page }) =>
    readdirSync(join(refs, page), { withFileTypes: true })
      .filter((d) => d.isDirectory() && frameKind(join(refs, page, d.name)) === 'png')
      .flatMap(({ name: frameId }): FrameSeal[] => {
        const dir = join(refs, page, frameId)
        const frame = `${page}/${frameId}`
        const file = join(dir, reviewFileName)
        const ref = parsePngRef(
          JSON.parse(readFileSync(join(dir, 'reference.json'), 'utf8')),
          join(dir, 'reference.json'),
        )
        const built = stateForFrame(page, ref.code, join(root, 'web', 'src', 'pages')) !== undefined
        if (!existsSync(file))
          return built
            ? [
                {
                  frame,
                  ok: false,
                  problem: 'missing',
                  detail: `a state lists ${ref.code}, but ${frame} has no ${reviewFileName}; run pnpm fidelity ${page} ${frameId} --review <file>`,
                },
              ]
            : []
        let data: unknown
        try {
          data = JSON.parse(readFileSync(file, 'utf8'))
        } catch (error) {
          return [
            { frame, ok: false, problem: 'invalid', detail: error instanceof Error ? error.message : String(error) },
          ]
        }
        const inputs = reviewInputs(root, page, frameId)
        return [{ frame, ...checkSeal(data, frameId, inputsDigest(inputs.files, inputs.library)) }]
      }),
  )
}
