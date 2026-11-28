// The review seal's import walk (reviewSeal.ts) reads import statements
// with a regular expression and skips a server file that only a type-only
// statement names. This check holds that walk to the module graph that
// Storybook's own build loads: `pnpm build-storybook` writes
// `web/storybook-static/preview-stats.json` (`--stats-json`), and every
// repository file that a page's stories or Storybook's config reach in it
// must be an input of each PNG frame of that page.
import { posix } from 'node:path'
import { z } from 'zod'

const stats = z.object({
  modules: z.array(
    z.object({
      id: z.string(),
      reasons: z.array(z.object({ moduleName: z.string() })).optional(),
    }),
  ),
})

/** Storybook's module edges, parsed: each importer with the modules it loads. Throws on another shape. */
export function storyEdges(data: unknown): Map<string, Set<string>> {
  const edges = new Map<string, Set<string>>()
  for (const m of stats.parse(data).modules)
    for (const r of m.reasons ?? []) {
      const next = edges.get(r.moduleName) ?? new Set<string>()
      next.add(m.id)
      edges.set(r.moduleName, next)
    }
  return edges
}

/** Where a Storybook module id points: a repository file, outside the repository, or a repository path no file is. */
export type GraphPath = { kind: 'repo'; path: string } | { kind: 'outside' } | { kind: 'unmapped'; path: string }

/**
 * Maps a Storybook module id to a path in the repository at `root`. Vite gives an id relative to `web/`
 * (`./src/…`, `./../shared/…`), an absolute path, or either behind a `\0` and with a `?query`. A package (any
 * `node_modules` folder) and an id outside `root` (`/virtual:/…`) are outside. A path in the repository that is not
 * one of `known` (the files git tracks or would track) is unmapped.
 */
export function graphPath(id: string, root: string, known: ReadonlySet<string>): GraphPath {
  const bare = id.replace(/^\0/, '').replace(/\?.*$/, '')
  const base = posix.normalize(root).replace(/\/$/, '')
  let path: string
  if (bare.startsWith('./')) path = posix.normalize(posix.join('web', bare))
  else if (bare.startsWith(`${base}/`)) path = posix.normalize(bare.slice(base.length + 1))
  else return { kind: 'outside' }
  if (path.startsWith('../') || path.split('/').includes('node_modules')) return { kind: 'outside' }
  return known.has(path) ? { kind: 'repo', path } : { kind: 'unmapped', path }
}

const repoPath = (id: string, root: string, known: ReadonlySet<string>) => {
  const p = graphPath(id, root, known)
  return p.kind === 'repo' ? p.path : undefined
}

/** Storybook's own entry page: the builder writes it, so no repository file is behind its id. */
const builderEntries: ReadonlySet<string> = new Set(['web/iframe.html'])

/**
 * The unmapped paths that fail the check: all but those git ignores (generated, as `web/styled-system/`, which the
 * seal stands for by Panda's config) and Storybook's own entry page.
 */
export function unhashedPaths(unmapped: readonly string[], ignored: ReadonlySet<string>): string[] {
  return unmapped.filter((p) => !ignored.has(p) && !builderEntries.has(p))
}

/** Every repository path in the graph that is not a known file, sorted: the check cannot hash it, so it must not pass. */
export function unmappedPaths(
  edges: ReadonlyMap<string, ReadonlySet<string>>,
  root: string,
  known: ReadonlySet<string>,
): string[] {
  const ids = new Set<string>([...edges.keys(), ...[...edges.values()].flatMap((s) => [...s])])
  return [
    ...new Set(
      [...ids].flatMap((id) => {
        const p = graphPath(id, root, known)
        return p.kind === 'unmapped' ? [p.path] : []
      }),
    ),
  ].sort()
}

/** The repository files that `page`'s stories and Storybook's config reach in the module graph. */
export function storyGraphFiles(
  edges: ReadonlyMap<string, ReadonlySet<string>>,
  page: string,
  root: string,
  known: ReadonlySet<string>,
): string[] {
  const ids = new Set<string>([...edges.keys(), ...[...edges.values()].flatMap((s) => [...s])])
  const isRoot = (path: string | undefined) =>
    path !== undefined &&
    ((path.startsWith(`web/src/pages/${page}/`) && path.endsWith('.stories.tsx')) || path.startsWith('web/.storybook/'))
  const queue = [...ids].filter((id) => isRoot(repoPath(id, root, known)))
  const seen = new Set<string>()
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (seen.has(id)) continue
    seen.add(id)
    for (const next of edges.get(id) ?? []) if (!seen.has(next)) queue.push(next)
  }
  return [...new Set([...seen].flatMap((id) => repoPath(id, root, known) ?? []))].sort()
}

/**
 * Why a frame's inputs miss its stories' graph, or undefined when they cover it. A page with no story in the graph
 * fails too, so a build without the page cannot pass by having nothing to compare.
 */
export function graphProblem(graph: readonly string[], inputs: readonly string[], page: string): string | undefined {
  if (!graph.some((p) => p.startsWith(`web/src/pages/${page}/`)))
    return `the Storybook graph has no story of ${page}: build Storybook with --stats-json first`
  const have = new Set(inputs)
  const missing = graph.filter((p) => !have.has(p))
  return missing.length > 0 ? `Storybook loads files the seal does not hash: ${missing.join(', ')}` : undefined
}
