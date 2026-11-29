#!/usr/bin/env node
// `pnpm check:seal-graph` (CI, after `pnpm build-storybook`): fails when
// Storybook's module graph loads a repository file that a PNG frame's
// review seal does not hash (sealGraph.ts). Prints one JSON line; exits 1
// on a problem.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './references.ts'
import { frameGraphProblems, storyEdges, unhashedPaths, unmappedPaths } from './sealGraph.ts'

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
const failed: { frame: string; problem: string }[] = []
const unmapped = unmappedPaths(edges, repoRoot, known)
// git check-ignore prints the paths it ignores and exits 1 when it ignores none.
const ignoredText = execFileSync('sh', ['-c', 'git check-ignore --stdin || [ $? -eq 1 ]'], {
  cwd: repoRoot,
  encoding: 'utf8',
  input: unmapped.join('\n'),
})
const unhashed = unhashedPaths(unmapped, new Set(ignoredText.split('\n').filter((p) => p !== '')))
if (unhashed.length > 0)
  failed.push({
    frame: '*',
    problem: `Storybook loads repository paths that are no known file: ${unhashed.join(', ')}`,
  })
const frames = frameGraphProblems(edges, repoRoot, known)
failed.push(...frames.failed)
const checked = frames.checked
console.log(JSON.stringify({ ok: failed.length === 0, checked, failed }))
process.exit(failed.length ? 1 : 0)
