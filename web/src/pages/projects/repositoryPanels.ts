// A repository card's CI jobs and Context drift panels (R6, R7; d-135) from
// the server's answers, for liveProjects.ts. The CI jobs: the slowest
// `shownJobs` (every frame draws 6), the others as a count and the most
// minutes of one. The drift check: its line (when it ran and the snapshot's
// short commit, where the frames name a worktree, which the server does not
// give: the accepted deviation), and its findings grouped by the rule that
// found them, the most findings first, then in the contract's order of the
// kinds, each group's paths once in the order the check printed them. Pure.
import { AgentsMdKind, type RepositoryCi, type RepositoryDriftRun } from '@bridge/contract'
import type { RepositoryDriftCheck, RepositoryJobs, RepositoryRow } from './types.ts'

/** How many jobs the CI jobs panel draws as bars (D02, T02, T02b and M02 draw 6). */
const shownJobs = 6

/** The title of each rule's group (D02 words three: over-budget, old-pointer and exempt). */
const ruleTitles = {
  missing: 'No AGENTS.md where one is needed',
  shim: 'Not the @AGENTS.md shim',
  stray: 'A CLAUDE.md with no AGENTS.md',
  unlinked: 'Not linked from its parent',
  'dead-link': 'A link to nothing',
  'old-pointer': 'Old pointer, not a link',
  'over-budget': 'Over the line limit',
  stub: 'Still a stub',
  exempt: 'In a folder that needs none',
} as const satisfies Record<AgentsMdKind, string>

/** The CI jobs panel of `ci`: the slowest jobs as bars, the rest as a count and their most minutes. */
export function jobsOf(ci: RepositoryCi): RepositoryJobs {
  const slowest = [...ci.jobs].sort((a, b) => b.medianMinutes - a.medianMinutes)
  const rest = slowest.slice(shownJobs)
  return {
    rows: slowest.slice(0, shownJobs).map((job) => ({ name: job.name, minutes: job.medianMinutes })),
    more: rest.length,
    moreMinutes: rest.length === 0 ? null : Math.max(...rest.map((job) => job.medianMinutes)),
    runs: ci.jobRuns,
  }
}

/** The findings of `run` grouped by rule, the most first. */
function groupsOf(run: RepositoryDriftRun): RepositoryDriftCheck['groups'] {
  const order: readonly AgentsMdKind[] = AgentsMdKind.options
  return order
    .map((kind) => {
      const found = run.findings.filter((f) => f.kind === kind)
      return { kind, title: ruleTitles[kind], paths: [...new Set(found.map((f) => f.path))], count: found.length }
    })
    .filter((group) => group.count > 0)
    .sort((a, b) => b.count - a.count || order.indexOf(a.kind) - order.indexOf(b.kind))
    .map(({ title, paths, count }) => ({ title, paths, count }))
}

/**
 * A repository's Drift findings tile and Context drift panel of its last run (null before the first) at `now`;
 * `age` writes how long ago a time was ("3h"). A failed run's code stays in the server's log.
 */
export function driftPartsOf(
  last: RepositoryDriftRun | null,
  now: Date,
  age: (iso: string) => string,
): Pick<RepositoryRow, 'drift' | 'driftCheck'> {
  if (last === null) return { drift: 'unchecked', driftCheck: { line: 'Not checked yet.', groups: [] } }
  const when = now.getTime() - Date.parse(last.checkedAt) < 60_000 ? 'just now' : `${age(last.checkedAt)} ago`
  const line = `Checked ${when}${last.commit === null ? '' : ` · ${last.commit.slice(0, 7)}`}.`
  if (last.result === 'failed')
    return { drift: 'failed', driftCheck: { line, groups: [], empty: 'No findings: the check did not run.' } }
  if (last.result === 'clean') return { drift: 0, driftCheck: { line, groups: [], total: 0, empty: 'No drift found.' } }
  const listed =
    last.total > last.findings.length
      ? { listed: `The groups count the first ${String(last.findings.length)} of ${String(last.total)} findings.` }
      : {}
  return { drift: last.total, driftCheck: { line, groups: groupsOf(last), total: last.total, ...listed } }
}
