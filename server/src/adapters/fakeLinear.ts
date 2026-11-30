// The fake of the Linear port (f-008 increment three & four) for tests: the issues
// of each team, as given, in-memory priority/triage writes, and the number of reads. No network.
import { type LinearPriority, QaIssueId } from '@bridge/contract'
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
  readonly created: {
    readonly team: string
    readonly title: string
    readonly description: string
    readonly issue: QaIssueId
  }[]
} {
  let reads = 0
  let nextNum = 500
  const created: {
    readonly team: string
    readonly title: string
    readonly description: string
    readonly issue: QaIssueId
  }[] = []
  const projectPriorities = new Map<string, LinearPriority>()
  const issuePriorities = new Map<string, LinearPriority>()
  return {
    created,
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
          const base = queue !== undefined && Object.hasOwn(queue.priorities, k) ? queue.priorities[k] : undefined
          const override = issuePriorities.get(k)
          if (base === undefined && override === undefined) return []
          return [[k, { issue: override ?? base?.issue ?? 0, project: base?.project ?? 0 }] as const]
        }),
      )
      const projects = (queue?.projects ?? []).map((p) => ({
        ...p,
        priority: projectPriorities.get(p.id) ?? p.priority,
        issues: p.issues.map((i) => ({ ...i, priority: issuePriorities.get(i.key) ?? i.priority })),
      }))
      return Promise.resolve(ok({ priorities, projects }))
    },
    setProjectPriority(projectId, priority) {
      projectPriorities.set(projectId, priority)
      return Promise.resolve(ok(undefined))
    },
    setIssuePriority(issueKey, priority) {
      issuePriorities.set(issueKey, priority)
      return Promise.resolve(ok(undefined))
    },
    createTriageIssue(team, input) {
      const issue = QaIssueId.parse(`${team}-${String(nextNum++)}`)
      issuePriorities.set(issue, 0)
      created.push({ team, ...input, issue })
      return Promise.resolve(ok(issue))
    },
    reads: () => reads,
  }
}
