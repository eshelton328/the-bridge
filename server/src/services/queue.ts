// The Queue of the Projects app (f-008 increment four, R9 to R14): a
// project's open PRs in the priority order of their Linear issues, with the
// owner chat of each branch, the team's Linear projects "Up next", priority
// writes (Linear and local) and Move to Linear. The open PRs come from the
// projects service's kept read, so the Queue makes no GitHub read of its own.
// A Linear or owners fault is never a read route's fault: the rows answer with
// what did read.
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
import { kept, type LinearFault, type LinearIssues } from './qa.ts'

/** Local PR priorities and moved-to-Linear issue IDs, keyed by `pr:<repo>#<number>`. */
export type LocalQueueData = {
  readonly priorities: Readonly<Record<string, LinearPriority>>
  readonly moved: Readonly<Record<string, QaIssueId>>
}

export type LocalQueueStore = {
  load(): Promise<Result<LocalQueueData, ProjectFault>>
  save(data: LocalQueueData): Promise<Result<void, ProjectFault>>
}

const emptyLocal: LocalQueueData = { priorities: {}, moved: {} }

function memoryLocalQueue(): LocalQueueStore {
  let state: LocalQueueData = emptyLocal
  return {
    load: () => Promise.resolve(ok(state)),
    save: (next) => {
      state = next
      return Promise.resolve(ok(undefined))
    },
  }
}

/** The answer, and the fault code of each part that did not read (for the log only), else null. */
type QueueOutcome = {
  readonly queue: QueueResponse
  readonly ownersFault: string | null
  readonly linearFault: string | null
}

export type QueueWriteFault = ProjectFault | LinearFault

export type Queue = {
  read(slug: ProjectSlug): Promise<Result<QueueOutcome | 'notFound', ProjectFault>>
  /** Sets the priority (0–4) of a Queue item (PR, local PR, Linear project or Linear issue) and returns the fresh queue. */
  setPriority(
    slug: ProjectSlug,
    item: QueueItemId,
    priority: LinearPriority,
  ): Promise<Result<QueueResponse | 'notFound', QueueWriteFault>>
  /** Files a Triage issue in Linear for a local PR item and returns the new issue key (R13). */
  moveToLinear(
    slug: ProjectSlug,
    item: QueueItemId,
  ): Promise<Result<QaIssueId | 'notFound' | 'noTeam', QueueWriteFault>>
  /** Calls `onChange` after each successful priority write or Move to Linear. */
  watch(onChange: (slug: ProjectSlug) => void): () => void
}

/** The service of an app with none: each call fails, so the route answers 500. */
export const noQueue: Queue = {
  read: () => Promise.resolve(err({ reason: 'failed', code: 'no-queue' })),
  setPriority: () => Promise.resolve(err({ reason: 'failed', code: 'no-queue' })),
  moveToLinear: () => Promise.resolve(err({ reason: 'failed', code: 'no-queue' })),
  watch: () => () => undefined,
}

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

type ResolvedTarget =
  | { readonly kind: 'localPr'; readonly key: string }
  | { readonly kind: 'linearIssue'; readonly issue: QaIssueId }
  | { readonly kind: 'linearProject'; readonly projectId: string }

export function createQueue({
  brain,
  projects,
  linear,
  localStore = memoryLocalQueue(),
  now = () => new Date(),
}: {
  readonly brain: BrainProjects
  readonly projects: Pick<Projects, 'get' | 'owners'>
  /** Linear; null when the server has no key, so `linear` is `notRead`. */
  readonly linear: LinearIssues | null
  readonly localStore?: LocalQueueStore
  readonly now?: () => Date
}): Queue {
  const source = linear === null ? null : kept(linear, now)
  const watchers = new Set<(slug: ProjectSlug) => void>()
  const changed = (slug: ProjectSlug) => {
    for (const watcher of [...watchers]) watcher(slug)
  }

  let writeChain: Promise<unknown> = Promise.resolve()
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = writeChain.then(work, work)
    writeChain = next.catch(() => undefined)
    return next
  }

  async function loadSnapshot(slug: ProjectSlug) {
    const [detail, records, owners, stored] = await Promise.all([
      projects.get(slug),
      brain.list(),
      projects.owners(slug),
      localStore.load(),
    ])
    if (!detail.ok) return detail
    if (detail.value === 'notFound') return ok('notFound' as const)
    if (!records.ok) return records
    const localData = stored.ok ? stored.value : emptyLocal
    const team = records.value.find((r) => r.slug === slug)?.linearTeam
    const pulls = detail.value.queue.inProgress.map((pull) => {
      const key = `pr:${pull.repository}#${String(pull.number)}`
      const movedIssue = Object.hasOwn(localData.moved, key) ? localData.moved[key] : undefined
      const branchIssue = team === undefined ? null : issueOfBranch(pull.branch, team)
      return { pull, key, issue: branchIssue ?? movedIssue ?? null }
    })
    const keys = [...new Set(pulls.flatMap((p) => (p.issue === null ? [] : [p.issue])))]
    const read =
      team === undefined
        ? null
        : source === null
          ? err({ reason: 'unavailable' as const, code: 'no-key' })
          : await source.queue(team, keys)
    const linearRead = read?.ok === true ? read.value : null
    const owned = owners.ok && owners.value !== 'notFound' ? owners.value : null
    const targets = new Map<QueueItemId, ResolvedTarget>()
    const localPulls = new Map<QueueItemId, { readonly key: string; readonly title: string; readonly url: string }>()

    const rows = pulls.map(({ pull, key, issue }) => {
      const id = itemId(key)
      const linearPrio = issue === null ? undefined : linearRead?.priorities.get(issue)
      const localPrio = Object.hasOwn(localData.priorities, key) ? (localData.priorities[key] ?? 0) : 0
      const priority: LinearPriority = issue === null ? localPrio : (linearPrio?.issue ?? 0)
      if (issue === null) {
        targets.set(id, { kind: 'localPr', key })
        localPulls.set(id, { key, title: pull.title, url: pull.url })
      } else {
        targets.set(id, { kind: 'linearIssue', issue })
      }
      const row: QueuePull = {
        kind: issue === null ? 'local' : 'pull',
        id,
        pull,
        issue,
        priority,
        owner: owned?.get(pull.repository)?.get(pull.branch) ?? null,
      }
      return { row, project: rank(linearPrio?.project ?? 0), local: issue === null }
    })
    // By the issue's project priority, then the issue's (R11); a local PR follows, ordered by local priority.
    rows.sort(
      (a, b) =>
        Number(a.local) - Number(b.local) || a.project - b.project || rank(a.row.priority) - rank(b.row.priority),
    )
    const upNext = (linearRead?.projects ?? [])
      .map((p) => {
        const pid = itemId(`project:${p.id}`)
        targets.set(pid, { kind: 'linearProject', projectId: p.id })
        const issues = [...p.issues]
          .sort((a, b) => rank(a.priority) - rank(b.priority))
          .slice(0, maxQueueIssues)
          .map((i) => {
            const iid = itemId(`issue:${i.key}`)
            const issueKey = QaIssueId.parse(i.key)
            targets.set(iid, { kind: 'linearIssue', issue: issueKey })
            return {
              id: iid,
              issue: issueKey,
              title: i.title,
              state: i.state,
              priority: i.priority,
            }
          })
        return {
          kind: 'linearProject' as const,
          id: pid,
          name: p.name,
          status: p.status,
          priority: p.priority,
          openIssues: p.openIssues,
          issues,
        }
      })
      .sort((a, b) => rank(a.priority) - rank(b.priority))

    return ok({
      team,
      targets,
      localPulls,
      outcome: {
        queue: {
          inProgress: rows.map((r) => r.row),
          unread: detail.value.queue.unread,
          upNext,
          linear:
            team === undefined ? ('noTeam' as const) : linearRead === null ? ('notRead' as const) : ('ok' as const),
        },
        ownersFault: owners.ok ? null : owners.error.code,
        linearFault: read === null || read.ok ? null : read.error.code,
      },
    })
  }

  return {
    async read(slug) {
      const snap = await loadSnapshot(slug)
      if (!snap.ok) return snap
      if (snap.value === 'notFound') return ok('notFound')
      return ok(snap.value.outcome)
    },

    setPriority: (slug, item, priority) =>
      serial(async () => {
        const snap = await loadSnapshot(slug)
        if (!snap.ok) return snap
        if (snap.value === 'notFound') return ok('notFound')
        const target = snap.value.targets.get(item)
        if (target === undefined) return ok('notFound')
        if (target.kind === 'localPr') {
          const loaded = await localStore.load()
          if (!loaded.ok) return loaded
          const next: LocalQueueData = {
            ...loaded.value,
            priorities: { ...loaded.value.priorities, [target.key]: priority },
          }
          const saved = await localStore.save(next)
          if (!saved.ok) return saved
        } else if (target.kind === 'linearProject') {
          if (source?.setProjectPriority === undefined) return err({ reason: 'unavailable', code: 'no-linear' })
          const res = await source.setProjectPriority(target.projectId, priority)
          if (!res.ok) return res
        } else {
          if (source?.setIssuePriority === undefined) return err({ reason: 'unavailable', code: 'no-linear' })
          const res = await source.setIssuePriority(target.issue, priority)
          if (!res.ok) return res
        }
        changed(slug)
        const fresh = await loadSnapshot(slug)
        if (!fresh.ok) return fresh
        if (fresh.value === 'notFound') return ok('notFound')
        return ok(fresh.value.outcome.queue)
      }),

    moveToLinear: (slug, item) =>
      serial(async () => {
        const snap = await loadSnapshot(slug)
        if (!snap.ok) return snap
        if (snap.value === 'notFound') return ok('notFound')
        if (snap.value.team === undefined) return ok('noTeam')
        const localPr = snap.value.localPulls.get(item)
        if (localPr === undefined) return ok('notFound')
        if (source?.createTriageIssue === undefined) return err({ reason: 'unavailable', code: 'no-linear' })
        const created = await source.createTriageIssue(snap.value.team, {
          title: localPr.title,
          description: localPr.url,
        })
        if (!created.ok) return created
        const loaded = await localStore.load()
        if (!loaded.ok) return loaded
        const next: LocalQueueData = {
          ...loaded.value,
          moved: { ...loaded.value.moved, [localPr.key]: created.value },
        }
        const saved = await localStore.save(next)
        if (!saved.ok) return saved
        changed(slug)
        return ok(created.value)
      }),

    watch(onChange) {
      watchers.add(onChange)
      return () => {
        watchers.delete(onChange)
      }
    },
  }
}
