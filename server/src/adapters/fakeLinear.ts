// The fake of the Linear port (f-008 increment three) for tests: the issues
// of each team, as given, and the number of reads. No network.
import { ok } from '@bridge/shared'
import type { IssuePriority, LinearIssue, LinearIssues, LinearProject } from '../services/qa.ts'

export type FakeIssue = LinearIssue

/** A team's Queue as Linear would give it: each issue's priorities and the open projects. */
export type FakeQueue = {
  readonly priorities: Readonly<Record<string, IssuePriority>>
  readonly projects: readonly LinearProject[]
}

/** A Linear that holds `teams` (team key to issues) and `queues` (team key to its Queue), and counts each read. */
export function createFakeLinear(
  teams: Readonly<Record<string, readonly FakeIssue[]>>,
  queues: Readonly<Record<string, FakeQueue>> = {},
): LinearIssues & {
  readonly reads: () => number
} {
  let reads = 0
  return {
    qaIssues(team, labels) {
      reads += 1
      const issues = teams[team] ?? []
      return Promise.resolve(ok(issues.filter((i) => i.labels.some((l) => labels.includes(l)))))
    },
    queue(team, keys) {
      reads += 1
      const queue = queues[team]
      const priorities = new Map(
        keys.flatMap((k) => {
          const p = queue !== undefined && Object.hasOwn(queue.priorities, k) ? queue.priorities[k] : undefined
          return p === undefined ? [] : [[k, p] as const]
        }),
      )
      return Promise.resolve(ok({ priorities, projects: queue?.projects ?? [] }))
    },
    reads: () => reads,
  }
}
