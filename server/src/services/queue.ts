// The Queue of the Projects app (f-008 increment four, R9 to R11, R14): a
// project's open PRs in the priority order of their Linear issues, with the
// owner chat of each branch, and the team's Linear projects "Up next". The
// open PRs come from the projects service's kept read, so the Queue makes no
// GitHub read of its own. A Linear or owners fault is never the route's
// fault: the rows answer with what did read.
import { createHash } from 'node:crypto'
import {
  type LinearPriority,
  maxQueueIssues,
  type ProjectSlug,
  QaIssueId,
  QueueItemId,
  type QueuePull,
  type QueueResponse,
} from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import type { BrainProjects, ProjectFault, Projects } from './projects.ts'
import { kept, type LinearIssues } from './qa.ts'

/** The answer, and the fault code of each part that did not read (for the log only), else null. */
type QueueOutcome = {
  readonly queue: QueueResponse
  readonly ownersFault: string | null
  readonly linearFault: string | null
}

export type Queue = { read(slug: ProjectSlug): Promise<Result<QueueOutcome | 'notFound', ProjectFault>> }

/** The service of an app with none: each read fails, so the route answers 500. */
export const noQueue: Queue = { read: () => Promise.resolve(err({ reason: 'failed', code: 'no-queue' })) }

/** The ID of a Queue item: 16 hex characters of the sha256 of its key, so no key goes in a URL. */
const itemId = (key: string) => QueueItemId.parse(createHash('sha256').update(key).digest('hex').slice(0, 16))

/** The issue key of the team that a branch names (`dev/ncc-12-queue` is NCC-12), else null. */
export function issueOfBranch(branch: string, team: string): QaIssueId | null {
  const found = new RegExp(`(?:^|[^a-z0-9])${team}-([0-9]+)(?![0-9])`, 'i').exec(branch)
  const key = QaIssueId.safeParse(found === null ? '' : `${team}-${String(Number(found[1]))}`)
  return key.success ? key.data : null
}

/** Urgent (1) first to Low (4), then No priority (0) last. */
const rank = (p: LinearPriority) => (p === 0 ? 5 : p)

export function createQueue({
  brain,
  projects,
  linear,
  now = () => new Date(),
}: {
  readonly brain: BrainProjects
  readonly projects: Pick<Projects, 'get' | 'owners'>
  /** Linear; null when the server has no key, so `linear` is `notRead`. */
  readonly linear: LinearIssues | null
  readonly now?: () => Date
}): Queue {
  const source = linear === null ? null : kept(linear, now)
  return {
    async read(slug) {
      const [detail, records, owners] = await Promise.all([projects.get(slug), brain.list(), projects.owners(slug)])
      if (!detail.ok) return detail
      if (detail.value === 'notFound') return ok('notFound')
      if (!records.ok) return records
      const team = records.value.find((r) => r.slug === slug)?.linearTeam
      const pulls = detail.value.queue.inProgress.map((pull) => ({
        pull,
        issue: team === undefined ? null : issueOfBranch(pull.branch, team),
      }))
      const keys = [...new Set(pulls.flatMap((p) => (p.issue === null ? [] : [p.issue])))]
      const read =
        team === undefined ? null : source === null ? err({ code: 'no-key' }) : await source.queue(team, keys)
      const linearRead = read?.ok === true ? read.value : null
      const owned = owners.ok && owners.value !== 'notFound' ? owners.value : null
      const rows = pulls.map(({ pull, issue }) => {
        const priority = issue === null ? undefined : linearRead?.priorities.get(issue)
        const row: QueuePull = {
          kind: issue === null ? 'local' : 'pull',
          id: itemId(`pr:${pull.repository}#${String(pull.number)}`),
          pull,
          issue,
          priority: priority?.issue ?? 0,
          owner: owned?.get(pull.repository)?.get(pull.branch) ?? null,
        }
        return { row, project: rank(priority?.project ?? 0), local: issue === null }
      })
      // By the issue's project priority, then the issue's (R11); a local PR follows; a sort is stable.
      rows.sort(
        (a, b) =>
          Number(a.local) - Number(b.local) || a.project - b.project || rank(a.row.priority) - rank(b.row.priority),
      )
      const upNext = (linearRead?.projects ?? [])
        .map((p) => ({
          kind: 'linearProject' as const,
          id: itemId(`project:${p.id}`),
          name: p.name,
          status: p.status,
          priority: p.priority,
          openIssues: p.openIssues,
          issues: [...p.issues]
            .sort((a, b) => rank(a.priority) - rank(b.priority))
            .slice(0, maxQueueIssues)
            .map((i) => ({
              id: itemId(`issue:${i.key}`),
              issue: i.key,
              title: i.title,
              state: i.state,
              priority: i.priority,
            })),
        }))
        .sort((a, b) => rank(a.priority) - rank(b.priority))
      return ok({
        queue: {
          inProgress: rows.map((r) => r.row),
          unread: detail.value.queue.unread,
          upNext,
          linear: team === undefined ? 'noTeam' : linearRead === null ? 'notRead' : 'ok',
        },
        ownersFault: owners.ok ? null : owners.error.code,
        linearFault: read === null || read.ok ? null : read.error.code,
      })
    },
  }
}
