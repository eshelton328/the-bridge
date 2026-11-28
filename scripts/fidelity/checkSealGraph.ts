#!/usr/bin/env node
// `pnpm check:seal-graph` (CI, after `pnpm build-storybook`): fails when
// Storybook's module graph loads a repository file that a PNG frame's
// review seal does not hash (sealGraph.ts). Prints one JSON line; exits 1
// on a problem.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { frameKind, repoRoot } from './references.ts'
import { reviewInputs } from './reviewSeal.ts'
import { graphProblem, storyEdges, storyGraphFiles } from './sealGraph.ts'

const statsFile = join(repoRoot, 'web', 'storybook-static', 'preview-stats.json')
if (!existsSync(statsFile)) {
  console.log(JSON.stringify({ ok: false, problem: `no ${statsFile}: run pnpm build-storybook first` }))
  process.exit(1)
}
const edges = storyEdges(JSON.parse(readFileSync(statsFile, 'utf8')))
const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
  cwd: repoRoot,
  encoding: 'utf8',
})
const known = new Set(listed.split('\0').filter((p) => p !== '' && existsSync(join(repoRoot, p))))
const refs = join(repoRoot, 'references')
const failed: { frame: string; problem: string }[] = []
let checked = 0
for (const page of readdirSync(refs, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  const frames = readdirSync(join(refs, page.name), { withFileTypes: true }).filter(
    (d) => d.isDirectory() && frameKind(join(refs, page.name, d.name)) === 'png',
  )
  if (frames.length === 0) continue
  const graph = storyGraphFiles(edges, page.name, known)
  for (const frame of frames) {
    checked += 1
    const problem = graphProblem(
      graph,
      reviewInputs(repoRoot, page.name, frame.name).files.map((f) => f.path),
      page.name,
    )
    if (problem !== undefined) failed.push({ frame: `${page.name}/${frame.name}`, problem })
  }
}
console.log(JSON.stringify({ ok: failed.length === 0, checked, failed }))
process.exit(failed.length ? 1 : 0)
