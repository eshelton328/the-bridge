// The QA tab & QA item page (f-008 increment three, d-126): Linear issues waiting for
// the owner's check, launch/stop/cleanup via `com.ncc.qa-helper`, persistent review drafts
// with attachments, and Submit review (posting threads + QA answer + single owner chat ping).
import { basename } from 'node:path'
import {
  type ChatId,
  type LinearPriority,
  maxProjectTitle,
  maxQaText,
  type ProjectSlug,
  type QaAnswer,
  type QaComment,
  type QaDraft,
  type QaDraftId,
  type QaDraftRequest,
  QaIssueId,
  QaItem,
  QaItemDetailResponse,
  type QaListResponse,
  type QaReviewResponse,
  type QaThread,
  type RepositoryId,
} from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import { z } from 'zod'
import type { PrInfoSource, QaMethodsReader } from '../adapters/ghPrHead.ts'
import type { QaHelperFault, QaHelperPort, QaLaunchEntry } from '../adapters/qaHelperClient.ts'
import type { AgentPort } from './agentPort.ts'
import type { BrainProjects, ProjectFault, ProjectRecord } from './projects.ts'
import { answerOf, askOf, isQaComment, type QaAsk, type QaCommentText } from './qaAsk.ts'
import type { UploadStore } from './uploadStore.ts'

/** An issue as the Linear port gives it: its key, title, link, state name, label names and comments. */
export type LinearIssue = {
  readonly key: string
  readonly title: string
  readonly url: string
  readonly state: string
  readonly labels: readonly string[]
  readonly comments: readonly QaCommentText[]
}

/** Linear does not answer, answers with what the server does not read, or the key file fails (500). */
export type LinearFault = { readonly reason: 'unavailable' | 'badReply' | 'failed'; readonly code: string }

/** An issue of a Linear project's Backlog or Todo (R10). */
type LinearQueueIssue = {
  readonly key: string
  readonly title: string
  readonly state: string
  readonly priority: LinearPriority
}

/** A team's Linear project that is not completed or canceled (R9), with its open issues' count. */
export type LinearProject = {
  readonly id: string
  readonly name: string
  readonly status: string
  readonly priority: LinearPriority
  readonly openIssues: number
  readonly issues: readonly LinearQueueIssue[]
}

/** The priority of an issue and of its Linear project (0 when it has none), for the Queue's order (R11). */
export type IssuePriority = { readonly issue: LinearPriority; readonly project: LinearPriority }

/** The Queue's read of one team: the priority of each issue asked for that Linear has, and its open projects. */
type LinearQueue = {
  readonly priorities: ReadonlyMap<string, IssuePriority>
  readonly projects: readonly LinearProject[]
}

/** The issues of one team with one of the labels, in any state, with their comments; and the Queue/QA writes. */
export type LinearIssues = {
  qaIssues(team: string, labels: readonly string[]): Promise<Result<readonly LinearIssue[], LinearFault>>
  /** `keys` are the team's issue keys (`NCC-12`) that the open PRs' branches name. */
  queue(team: string, keys: readonly string[]): Promise<Result<LinearQueue, LinearFault>>
  /** Sets a Linear project's priority (R12). */
  setProjectPriority?(projectId: string, priority: LinearPriority): Promise<Result<void, LinearFault>>
  /** Sets a Linear issue's priority by its key (`NCC-12`, R12). */
  setIssuePriority?(issueKey: QaIssueId, priority: LinearPriority): Promise<Result<void, LinearFault>>
  /** Creates a new issue in the team's Triage state and returns its key (R13). */
  createTriageIssue?(
    team: string,
    input: { readonly title: string; readonly description: string },
  ): Promise<Result<QaIssueId, LinearFault>>
  /** Posts a comment or reply on an issue and returns its Linear UUID (R14). */
  createComment?(issueKey: QaIssueId, body: string, parentId?: string | null): Promise<Result<string, LinearFault>>
}

/** Drafts and server-posted comment UUIDs persisted beside the DB (`qa.json`). */
export type QaStoreData = {
  readonly drafts: Readonly<Record<string, readonly QaDraft[]>>
  readonly posted: readonly string[]
}

export type QaStore = {
  load(): Promise<Result<QaStoreData, ProjectFault>>
  save(data: QaStoreData): Promise<Result<void, ProjectFault>>
}

const emptyStoreData: QaStoreData = { drafts: {}, posted: [] }

function memoryQaStore(): QaStore {
  let state: QaStoreData = emptyStoreData
  return {
    load: () => Promise.resolve(ok(state)),
    save: (next) => {
      state = next
      return Promise.resolve(ok(undefined))
    },
  }
}

/** The QA labels of d-126. */
const qaLabels = { beforeMerge: 'Branch', afterMerge: 'Main' } as const
/** How long one read of a team's issues is kept (backend-coord). */
const linearKeptMs = 30_000

const answerWords: Record<QaAnswer, string> = {
  approve: 'Approved',
  changes: 'Changes requested',
  deny: 'Denied',
}

type NotFound = 'notFound'

export type QaActionFault =
  | LinearFault
  | { readonly reason: 'notReady'; readonly state: 'launchLimit' | 'launching' | 'noMethod' | 'noAsk' }

export type Qa = {
  list(slug: ProjectSlug): Promise<Result<QaListResponse | NotFound, LinearFault>>
  /** One item's page (R11 to R13): its row, steps, method, owner, threads and drafts; `notFound` when unlisted. */
  item(slug: ProjectSlug, issue: QaIssueId): Promise<Result<QaItemDetailResponse | NotFound, LinearFault>>
  /** Starts a QA build of the issue's PR branch through `com.ncc.qa-helper` (R7, R9). */
  launch(slug: ProjectSlug, issue: QaIssueId): Promise<Result<QaItem | NotFound, QaActionFault>>
  /** Stops a running QA build for `issue` (R8). */
  stop(slug: ProjectSlug, issue: QaIssueId): Promise<Result<QaItem | NotFound, QaActionFault>>
  /** Stops all running QA builds for the project (R8). */
  stopAll(slug: ProjectSlug): Promise<Result<QaListResponse | NotFound, QaActionFault>>
  /** Saves or updates a draft comment/reply with attachments (R13). */
  saveDraft(
    slug: ProjectSlug,
    issue: QaIssueId,
    draftId: QaDraftId,
    input: QaDraftRequest,
  ): Promise<Result<QaDraft | NotFound, LinearFault>>
  /** Deletes a draft comment/reply (R13). */
  deleteDraft(slug: ProjectSlug, issue: QaIssueId, draftId: QaDraftId): Promise<Result<boolean | NotFound, LinearFault>>
  /** Posts all drafts in order, posts the QA answer comment, and pings the live owner chat once (R14). */
  submitReview(
    slug: ProjectSlug,
    issue: QaIssueId,
    answer: QaAnswer,
  ): Promise<Result<QaReviewResponse | NotFound, LinearFault>>
  /** Calls `onChange` whenever a launch, stop, draft or review changes the project's QA state. */
  watch(onChange: (slug: ProjectSlug) => void): () => void
}

/** The service of an app with none: each call is `unavailable`, so each QA route answers 503. */
export const noQa: Qa = {
  list: () => Promise.resolve(err({ reason: 'unavailable', code: 'no-qa' })),
  item: () => Promise.resolve(err({ reason: 'unavailable', code: 'no-qa' })),
  launch: () => Promise.resolve(err({ reason: 'unavailable', code: 'no-qa' })),
  stop: () => Promise.resolve(err({ reason: 'unavailable', code: 'no-qa' })),
  stopAll: () => Promise.resolve(err({ reason: 'unavailable', code: 'no-qa' })),
  saveDraft: () => Promise.resolve(err({ reason: 'unavailable', code: 'no-qa' })),
  deleteDraft: () => Promise.resolve(err({ reason: 'unavailable', code: 'no-qa' })),
  submitReview: () => Promise.resolve(err({ reason: 'unavailable', code: 'no-qa' })),
  watch: () => () => undefined,
}

/** One read's answer by its key, kept `linearKeptMs` from its end; one in flight is shared, a failed one not kept. */
function keptReads<T>(now: () => Date) {
  type Entry = { at: number | null; readonly answer: Promise<Result<T, LinearFault>> }
  const last = new Map<string, Entry>()
  const read = (key: string, load: () => Promise<Result<T, LinearFault>>) => {
    const entry = last.get(key)
    if (entry !== undefined && (entry.at === null || now().getTime() - entry.at < linearKeptMs)) return entry.answer
    const answer = Promise.resolve()
      .then(load)
      .catch(() => err({ reason: 'failed' as const, code: 'threw' }))
    const fresh: Entry = { at: null, answer }
    last.set(key, fresh)
    void answer.then((result) => {
      if (last.get(key) !== fresh) return
      if (result.ok) fresh.at = now().getTime()
      else last.delete(key)
    })
    return answer
  }
  const clear = () => {
    last.clear()
  }
  return { read, clear }
}

/**
 * Each team's answer kept `linearKeptMs` from its end (a Queue read by its team and keys); one in flight is shared, a
 * failed one not kept, a throw `threw`. Any successful write drops kept reads so the next read reflects the write.
 */
export function kept(linear: LinearIssues, now: () => Date): LinearIssues {
  const qa = keptReads<readonly LinearIssue[]>(now)
  const queue = keptReads<LinearQueue>(now)
  return {
    qaIssues: (team, labels) => qa.read(team, () => linear.qaIssues(team, labels)),
    queue: (team, keys) => queue.read(JSON.stringify([team, [...keys].sort()]), () => linear.queue(team, keys)),
    ...(linear.setProjectPriority === undefined
      ? {}
      : {
          setProjectPriority: async (projectId, priority) => {
            const res = await linear.setProjectPriority!(projectId, priority)
            if (res.ok) queue.clear()
            return res
          },
        }),
    ...(linear.setIssuePriority === undefined
      ? {}
      : {
          setIssuePriority: async (issueKey, priority) => {
            const res = await linear.setIssuePriority!(issueKey, priority)
            if (res.ok) queue.clear()
            return res
          },
        }),
    ...(linear.createTriageIssue === undefined
      ? {}
      : {
          createTriageIssue: async (team, input) => {
            const res = await linear.createTriageIssue!(team, input)
            if (res.ok) queue.clear()
            return res
          },
        }),
    ...(linear.createComment === undefined
      ? {}
      : {
          createComment: async (issueKey, body, parentId) => {
            const res = await linear.createComment!(issueKey, body, parentId)
            if (res.ok) qa.clear()
            return res
          },
        }),
  }
}

const isoTime = z.iso.datetime()

const timed = (comments: readonly QaCommentText[]) => comments.filter((c) => isoTime.safeParse(c.createdAt).success)
const byTime = (a: { at: string }, b: { at: string }) => Date.parse(a.at) - Date.parse(b.at)

const anchorPrefix = /^Screen:\s*([^\n]+)\r?\n(?:\r?\n)?/

/** Parses an optional `Screen: <anchor>` first line out of a root thread comment. */
function splitAnchor(text: string): { readonly anchor: string | null; readonly body: string } {
  const m = anchorPrefix.exec(text)
  if (m?.[1] === undefined) return { anchor: null, body: text }
  return { anchor: m[1].trim().slice(0, 200) || null, body: text.slice(m[0].length) }
}

/** The row of an issue, null when it is not in either table, or 'bad' when the contract does not take it. */
function builtOf(
  project: ProjectRecord,
  issue: LinearIssue,
  recordedPosts: ReadonlySet<string>,
  webMethods: ReadonlySet<RepositoryId>,
  launchEntry: QaLaunchEntry | undefined,
  ciFailing: boolean,
): { readonly item: QaItem; readonly ask: QaAsk | null } | null | 'bad' {
  const comments = timed(issue.comments)
  const answer = answerOf(comments, recordedPosts)
  const phase =
    issue.labels.includes(qaLabels.beforeMerge) && issue.state === 'QA'
      ? 'beforeMerge'
      : issue.labels.includes(qaLabels.afterMerge) && issue.state === 'Done' && answer === null
        ? 'afterMerge'
        : null
  if (phase === null) return null
  const ask = askOf(
    comments,
    project.repositories.map((r) => r.id),
  )
  const answered =
    answer !== null && (ask === null || Date.parse(answer.at) > Date.parse(ask.at)) ? answer.answer : null
  const hasMethod = ask?.repository !== null && ask?.repository !== undefined && webMethods.has(ask.repository)
  const worktree = phase === 'afterMerge' ? 'servedApp' : (launchEntry?.state ?? 'stopped')
  const status = ciFailing
    ? 'ciFailing'
    : answered === 'approve'
      ? 'approved'
      : answered === 'changes'
        ? 'changesRequested'
        : 'waiting'
  const blocked =
    phase === 'afterMerge'
      ? null
      : ask === null
        ? 'noAsk'
        : ask.pr === null
          ? 'noPr'
          : !hasMethod
            ? 'noMethod'
            : ciFailing
              ? 'ciFailing'
              : null
  const item = QaItem.safeParse({
    issue: issue.key,
    title: issue.title.slice(0, maxProjectTitle),
    phase,
    repository: ask?.repository ?? null,
    pr: ask?.pr ?? null,
    status,
    worktree,
    comments: comments.filter((c) => !isQaComment(c)).length,
    askedAt: ask?.at ?? null,
    issueUrl: issue.url,
    launch: {
      url: phase === 'beforeMerge' ? (launchEntry?.url ?? null) : null,
      blocked,
    },
  })
  return item.success ? { item: item.data, ask } : 'bad'
}

/**
 * The review threads (R12): the comments that are not an ask or an answer, each reply under the first comment of
 * its parent's thread, in time order. Extracts an optional `Screen: <anchor>` prefix from the thread root.
 */
function threadsOf(comments: readonly QaCommentText[], recordedPosts: ReadonlySet<string>): QaThread[] {
  const shown = comments.filter((c) => !isQaComment(c))
  const parentOf = new Map(shown.map((c) => [c.id, c.parentId ?? null]))
  const rootOf = (id: string): string => {
    const seen = new Set([id])
    let at = id
    for (;;) {
      const parent = parentOf.get(at)
      if (parent === undefined || parent === null || !parentOf.has(parent) || seen.has(parent)) return at
      seen.add(parent)
      at = parent
    }
  }
  const threads = new Map<string, QaComment[]>()
  for (const c of shown) {
    const comment: QaComment = {
      id: c.id,
      author: recordedPosts.has(c.id) ? { kind: 'owner', name: 'You' } : { kind: 'agent', name: 'Agent' },
      at: c.createdAt,
      text: c.body.slice(0, maxQaText),
      attachments: [],
    }
    const root = rootOf(c.id)
    threads.set(root, [...(threads.get(root) ?? []), comment])
  }
  return [...threads.values()]
    .map((list) => list.sort(byTime))
    .sort((a, b) => Date.parse(a[0]?.at ?? '') - Date.parse(b[0]?.at ?? ''))
    .map((list) => {
      const first = list[0]
      if (first === undefined) return { anchor: null, comments: list }
      const split = splitAnchor(first.text)
      return {
        anchor: split.anchor,
        comments: [{ ...first, text: split.body }, ...list.slice(1)],
      }
    })
}

const newestAsk = (a: QaItem, b: QaItem) =>
  (b.askedAt === null ? 0 : Date.parse(b.askedAt)) - (a.askedAt === null ? 0 : Date.parse(a.askedAt))

const draftKey = (slug: ProjectSlug, issue: QaIssueId) => `${slug}/${issue}`

function mapHelperFault(fault: QaHelperFault): QaActionFault {
  if (fault.reason === 'notReady') return fault
  return { reason: fault.reason, code: fault.code }
}

export function createQa({
  brain,
  linear,
  helper,
  methods,
  prInfo,
  store = memoryQaStore(),
  uploads,
  agents,
  now = () => new Date(),
}: {
  readonly brain: BrainProjects
  /** Linear; null when the server has no key, so each read is `unavailable`. */
  readonly linear: LinearIssues | null
  /** QA launch helper Unix-socket port (optional; when unset, launches stay stopped). */
  readonly helper?: QaHelperPort | null
  /** Reads `<brain>/projects/<slug>/facts/qa.json` for web launch methods. */
  readonly methods?: QaMethodsReader
  /** Reads GitHub PR head SHA and CI status via `gh`. */
  readonly prInfo?: PrInfoSource
  /** Persistent store for drafts and server-posted comment IDs (`qa.json`). */
  readonly store?: QaStore
  /** Upload store for resolving draft attachment names. */
  readonly uploads?: Pick<UploadStore, 'attachment'>
  /** AgentPort for resolving live owner chat and sending the fixed review prompt (R14). */
  readonly agents?: Pick<AgentPort, 'listWorkspaces' | 'sendPrompt'>
  readonly now?: () => Date
}): Qa {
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

  const readStore = async (): Promise<QaStoreData> => {
    const loaded = await store.load()
    return loaded.ok ? loaded.value : emptyStoreData
  }

  /** Resolves an ask's `Owner: <chat>` name to a live `ChatId`, or null if no live chat matches. */
  const resolveOwnerChat = async (ownerName: string | null): Promise<ChatId | null> => {
    if (ownerName === null || agents === undefined) return null
    const spaces = await agents.listWorkspaces()
    if (!spaces.ok) return null
    const needle = ownerName.trim().toLowerCase()
    for (const space of spaces.value) {
      for (const chat of space.chats) {
        if (chat.kind === 'shell') continue
        if (chat.title.trim().toLowerCase() === needle || chat.id.toLowerCase() === needle) return chat.id
      }
    }
    return null
  }

  type BuiltRow = {
    readonly project: ProjectRecord
    readonly item: QaItem
    readonly ask: QaAsk | null
    readonly comments: readonly QaCommentText[]
    readonly hasMethod: boolean
  }

  /** Reads the project's QA rows merged with helper status, facts launch methods, and PR CI status. */
  const rowsOf = async (
    slug: ProjectSlug,
    opts: { readonly cleanLeft?: boolean; readonly launchesOverride?: readonly QaLaunchEntry[] } = {},
  ): Promise<
    Result<{ readonly project: ProjectRecord; readonly rows: readonly BuiltRow[] } | NotFound, LinearFault>
  > => {
    const projects = await brain.list()
    if (!projects.ok) return err({ reason: 'failed', code: projects.error.code })
    const project = projects.value.find((p) => p.slug === slug)
    if (project === undefined) return ok('notFound')
    if (project.linearTeam === undefined) return ok({ project, rows: [] })
    if (source === null) return err({ reason: 'unavailable', code: 'no-key' })

    const [issues, webMethods, storeData, helperStatus] = await Promise.all([
      source.qaIssues(project.linearTeam, Object.values(qaLabels)),
      methods?.read(slug) ?? Promise.resolve(new Set<RepositoryId>()),
      readStore(),
      opts.launchesOverride !== undefined
        ? Promise.resolve(ok(opts.launchesOverride))
        : helper !== undefined && helper !== null
          ? helper.status()
          : Promise.resolve(ok([] as readonly QaLaunchEntry[])),
    ])
    if (!issues.ok) return issues
    const recordedPosts = new Set(storeData.posted)
    const launches = helperStatus.ok ? helperStatus.value : []
    const launchByIssue = new Map(launches.map((l) => [l.issue, l]))

    const repoMap = new Map(project.repositories.map((r) => [r.id, r]))
    const rows: BuiltRow[] = []
    const activeBeforeMerge = new Set<QaIssueId>()

    for (const issue of issues.value) {
      const comments = timed(issue.comments)
      const prelimAsk = askOf(
        comments,
        project.repositories.map((r) => r.id),
      )
      let ciFailing = false
      if (
        prInfo !== undefined &&
        prelimAsk?.repository !== null &&
        prelimAsk?.repository !== undefined &&
        prelimAsk.pr !== null &&
        issue.labels.includes(qaLabels.beforeMerge) &&
        issue.state === 'QA'
      ) {
        const gh = repoMap.get(prelimAsk.repository)?.github
        if (gh !== null && gh !== undefined) {
          const info = await prInfo.read(gh, prelimAsk.pr)
          if (info.ok) ciFailing = info.value.ciFailing
        }
      }
      const key = QaIssueId.safeParse(issue.key)
      const launchEntry = key.success ? launchByIssue.get(key.data) : undefined
      const one = builtOf(project, issue, recordedPosts, webMethods, launchEntry, ciFailing)
      if (one === 'bad') return err({ reason: 'badReply', code: 'item' })
      if (one !== null) {
        if (one.item.phase === 'beforeMerge') activeBeforeMerge.add(one.item.issue)
        const hasMethod =
          one.ask?.repository !== null && one.ask?.repository !== undefined && webMethods.has(one.ask.repository)
        rows.push({ project, item: one.item, ask: one.ask, comments, hasMethod })
      }
    }

    // R20: a list read stops any running launch whose issue left before-merge QA.
    if (opts.cleanLeft === true && helper !== undefined && helper !== null && launches.length > 0) {
      const repoIds = new Set(project.repositories.map((r) => r.id))
      const left = launches.filter((l) => repoIds.has(l.repo) && !activeBeforeMerge.has(l.issue)).map((l) => l.issue)
      if (left.length > 0) void helper.clean(left).catch(() => undefined)
    }

    return ok({ project, rows })
  }

  const list = async (slug: ProjectSlug): Promise<Result<QaListResponse | NotFound, LinearFault>> => {
    const read = await rowsOf(slug, { cleanLeft: true })
    if (!read.ok) return read
    if (read.value === 'notFound') return ok('notFound')
    return ok({ items: read.value.rows.map((r) => r.item).sort(newestAsk) })
  }

  const item = async (
    slug: ProjectSlug,
    issue: QaIssueId,
  ): Promise<Result<QaItemDetailResponse | NotFound, LinearFault>> => {
    const read = await rowsOf(slug)
    if (!read.ok) return read
    if (read.value === 'notFound') return ok('notFound')
    const row = read.value.rows.find((r) => r.item.issue === issue)
    if (row === undefined) return ok('notFound')
    // R20: reset 4-hour idle timer when the issue is viewed while running.
    if (
      helper !== undefined &&
      helper !== null &&
      (row.item.worktree === 'running' || row.item.worktree === 'starting')
    )
      void helper.touch(issue).catch(() => undefined)
    const [storeData, owner] = await Promise.all([readStore(), resolveOwnerChat(row.ask?.owner ?? null)])
    const recordedPosts = new Set(storeData.posted)
    const drafts = storeData.drafts[draftKey(slug, issue)] ?? []
    const detail = QaItemDetailResponse.safeParse({
      item: row.item,
      steps: row.ask?.steps ?? [],
      method: row.hasMethod ? 'Web app over Tailscale' : null,
      owner,
      threads: threadsOf(row.comments, recordedPosts),
      drafts: [...drafts],
    })
    return detail.success ? ok(detail.data) : err({ reason: 'badReply', code: 'detail' })
  }

  const launch = async (slug: ProjectSlug, issue: QaIssueId): Promise<Result<QaItem | NotFound, QaActionFault>> => {
    const read = await rowsOf(slug)
    if (!read.ok) return read
    if (read.value === 'notFound') return ok('notFound')
    const row = read.value.rows.find((r) => r.item.issue === issue)
    if (row === undefined) return ok('notFound')
    if (row.ask === null) return err({ reason: 'notReady', state: 'noAsk' })
    if (row.ask.repository === null || row.ask.pr === null) return err({ reason: 'notReady', state: 'noAsk' })
    if (!row.hasMethod) return err({ reason: 'notReady', state: 'noMethod' })
    if (helper === undefined || helper === null) return err({ reason: 'unavailable', code: 'no-helper' })
    const repo = read.value.project.repositories.find((r) => r.id === row.ask?.repository)
    if (repo?.github === null || repo?.github === undefined) return err({ reason: 'notReady', state: 'noMethod' })
    if (prInfo === undefined) return err({ reason: 'failed', code: 'no-pr-info' })
    const info = await prInfo.read(repo.github, row.ask.pr)
    if (!info.ok) return err({ reason: 'failed', code: `gh-${info.error.code}` })
    const launched = await helper.launch(issue, row.ask.repository, info.value.headSha)
    if (!launched.ok) return err(mapHelperFault(launched.error))
    changed(slug)
    const after = await rowsOf(slug, { launchesOverride: launched.value })
    if (!after.ok) return after
    if (after.value === 'notFound') return ok('notFound')
    const updated = after.value.rows.find((r) => r.item.issue === issue)
    return ok(updated === undefined ? 'notFound' : updated.item)
  }

  const stop = async (slug: ProjectSlug, issue: QaIssueId): Promise<Result<QaItem | NotFound, QaActionFault>> => {
    const read = await rowsOf(slug)
    if (!read.ok) return read
    if (read.value === 'notFound') return ok('notFound')
    const row = read.value.rows.find((r) => r.item.issue === issue)
    if (row === undefined) return ok('notFound')
    if (helper === undefined || helper === null) return err({ reason: 'unavailable', code: 'no-helper' })
    const stopped = await helper.stop(issue)
    if (!stopped.ok && !(stopped.error.reason === 'failed' && stopped.error.code === 'notListed'))
      return err(mapHelperFault(stopped.error))
    changed(slug)
    const after = await rowsOf(slug, stopped.ok ? { launchesOverride: stopped.value } : {})
    if (!after.ok) return after
    if (after.value === 'notFound') return ok('notFound')
    const updated = after.value.rows.find((r) => r.item.issue === issue)
    return ok(updated === undefined ? 'notFound' : updated.item)
  }

  const stopAll = async (slug: ProjectSlug): Promise<Result<QaListResponse | NotFound, QaActionFault>> => {
    const read = await rowsOf(slug)
    if (!read.ok) return read
    if (read.value === 'notFound') return ok('notFound')
    if (helper === undefined || helper === null) return err({ reason: 'unavailable', code: 'no-helper' })
    const stopped = await helper.stopAll()
    if (!stopped.ok) return err(mapHelperFault(stopped.error))
    changed(slug)
    const after = await rowsOf(slug, { launchesOverride: stopped.value })
    if (!after.ok) return after
    if (after.value === 'notFound') return ok('notFound')
    return ok({ items: after.value.rows.map((r) => r.item).sort(newestAsk) })
  }

  const saveDraft = (
    slug: ProjectSlug,
    issue: QaIssueId,
    draftId: QaDraftId,
    input: QaDraftRequest,
  ): Promise<Result<QaDraft | NotFound, LinearFault>> =>
    serial(async () => {
      const read = await rowsOf(slug)
      if (!read.ok) return read
      if (read.value === 'notFound') return ok('notFound')
      const row = read.value.rows.find((r) => r.item.issue === issue)
      if (row === undefined) return ok('notFound')
      const ownerChat = await resolveOwnerChat(row.ask?.owner ?? null)

      const attachments = await Promise.all(
        input.attachments.map(async (upload) => {
          const looked =
            uploads === undefined || ownerChat === null ? null : await uploads.attachment(upload, ownerChat)
          const name =
            looked !== null && looked.ok && looked.value !== null
              ? basename(looked.value)
              : `attachment-${upload.slice(0, 8)}`
          return { upload, name }
        }),
      )
      const draft: QaDraft = {
        id: draftId,
        thread: input.thread,
        anchor: input.anchor,
        text: input.text,
        attachments,
      }
      const data = await readStore()
      const key = draftKey(slug, issue)
      const existing = data.drafts[key] ?? []
      const idx = existing.findIndex((d) => d.id === draftId)
      const nextList = idx >= 0 ? existing.map((d, i) => (i === idx ? draft : d)) : [...existing, draft]
      const saved = await store.save({ ...data, drafts: { ...data.drafts, [key]: nextList } })
      if (!saved.ok) return err({ reason: 'failed', code: saved.error.code })
      changed(slug)
      return ok(draft)
    })

  const deleteDraft = (
    slug: ProjectSlug,
    issue: QaIssueId,
    draftId: QaDraftId,
  ): Promise<Result<boolean | NotFound, LinearFault>> =>
    serial(async () => {
      const read = await rowsOf(slug)
      if (!read.ok) return read
      if (read.value === 'notFound') return ok('notFound')
      if (!read.value.rows.some((r) => r.item.issue === issue)) return ok('notFound')
      const data = await readStore()
      const key = draftKey(slug, issue)
      const existing = data.drafts[key] ?? []
      const nextList = existing.filter((d) => d.id !== draftId)
      const removed = nextList.length !== existing.length
      if (removed) {
        const nextDrafts = { ...data.drafts }
        if (nextList.length === 0) delete nextDrafts[key]
        else nextDrafts[key] = nextList
        const saved = await store.save({ ...data, drafts: nextDrafts })
        if (!saved.ok) return err({ reason: 'failed', code: saved.error.code })
        changed(slug)
      }
      return ok(removed)
    })

  const submitReview = (
    slug: ProjectSlug,
    issue: QaIssueId,
    answer: QaAnswer,
  ): Promise<Result<QaReviewResponse | NotFound, LinearFault>> =>
    serial(async () => {
      const read = await rowsOf(slug)
      if (!read.ok) return read
      if (read.value === 'notFound') return ok('notFound')
      const row = read.value.rows.find((r) => r.item.issue === issue)
      if (row === undefined) return ok('notFound')
      if (source?.createComment === undefined) return err({ reason: 'unavailable', code: 'no-linear' })

      const data = await readStore()
      const key = draftKey(slug, issue)
      const pending = [...(data.drafts[key] ?? [])]
      const postedIds = [...data.posted]
      let postedCount = 0

      // Post each draft in order, saving progress after each so partial failure never duplicates.
      const remaining = [...pending]
      for (const draft of pending) {
        const parts: string[] = []
        if (draft.thread === null && draft.anchor !== null && draft.anchor.trim() !== '')
          parts.push(`Screen: ${draft.anchor.trim()}`)
        if (draft.text.trim() !== '') parts.push(draft.text.trim())
        if (draft.attachments.length > 0) {
          const list = draft.attachments.map((a) => `- Attachment: ${a.name}`).join('\n')
          parts.push(list)
        }
        const body = parts.join('\n\n')
        const created = await source.createComment(issue, body, draft.thread)
        if (!created.ok) {
          // Persist whatever already went through before returning the error.
          const nextDrafts = { ...data.drafts, [key]: remaining }
          await store.save({ drafts: nextDrafts, posted: postedIds })
          return created
        }
        postedIds.push(created.value)
        postedCount += 1
        remaining.shift()
      }

      // Post the QA answer comment.
      const word = answerWords[answer]
      const answerRes = await source.createComment(issue, `QA answer: ${word}`, null)
      if (!answerRes.ok) {
        const nextDrafts = { ...data.drafts }
        if (remaining.length === 0) delete nextDrafts[key]
        else nextDrafts[key] = remaining
        await store.save({ drafts: nextDrafts, posted: postedIds })
        return answerRes
      }
      postedIds.push(answerRes.value)

      const nextDrafts = { ...data.drafts }
      delete nextDrafts[key]
      const saved = await store.save({ drafts: nextDrafts, posted: postedIds })
      if (!saved.ok) return err({ reason: 'failed', code: saved.error.code })

      // R14: send one fixed prompt to the owner chat (answer word + issue URL only — never comment text).
      let prompted = false
      const ownerChat = await resolveOwnerChat(row.ask?.owner ?? null)
      if (ownerChat !== null && agents !== undefined) {
        const fixedPrompt = `QA review submitted (${word}) for ${issue}: ${row.item.issueUrl}`
        const sent = await agents.sendPrompt(ownerChat, fixedPrompt)
        if (sent.ok && sent.value === 'sent') prompted = true
      }

      changed(slug)
      return ok({ posted: postedCount, prompted })
    })

  return {
    list,
    item,
    launch,
    stop,
    stopAll,
    saveDraft,
    deleteDraft,
    submitReview,
    watch(onChange) {
      watchers.add(onChange)
      return () => {
        watchers.delete(onChange)
      }
    },
  }
}
