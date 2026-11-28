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

/**
 * The repository path of a Storybook module id, or undefined for one outside the repository's `known` files
 * (a package, a virtual module, generated CSS). Ids are relative to `web/` (`./src/…`, `./../shared/…`).
 */
export function graphPath(id: string, known: ReadonlySet<string>): string | undefined {
  const bare = id.replace(/^\0/, '').replace(/\?.*$/, '')
  if (!bare.startsWith('./')) return undefined
  const path = posix.normalize(posix.join('web', bare))
  return known.has(path) ? path : undefined
}

/** The repository files that `page`'s stories and Storybook's config reach in the module graph. */
export function storyGraphFiles(
  edges: ReadonlyMap<string, ReadonlySet<string>>,
  page: string,
  known: ReadonlySet<string>,
): string[] {
  const ids = new Set<string>([...edges.keys(), ...[...edges.values()].flatMap((s) => [...s])])
  const isRoot = (path: string | undefined) =>
    path !== undefined &&
    ((path.startsWith(`web/src/pages/${page}/`) && path.endsWith('.stories.tsx')) || path.startsWith('web/.storybook/'))
  const queue = [...ids].filter((id) => isRoot(graphPath(id, known)))
  const seen = new Set<string>()
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (seen.has(id)) continue
    seen.add(id)
    for (const next of edges.get(id) ?? []) if (!seen.has(next)) queue.push(next)
  }
  return [...new Set([...seen].flatMap((id) => graphPath(id, known) ?? []))].sort()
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
