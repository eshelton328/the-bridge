// The live source of the Projects page: its home in development and
// `?source=live` (as the Artifacts home, d-117). The loader reads the brain's
// projects from the-bridge server (`GET /api/projects`) through the typed RPC
// client and puts them on the home's cards, in the server's order: the pinned
// ones first, then by name (R2). A pin (`pinProject`) sends
// `PUT /api/projects/:slug/pin`; the entry then reads the list again, so the
// card moves (R3). The pins are a server file, so each device sees them.
// A project's page reads its project (`GET /api/projects/:slug`, R4); a slug
// the server does not know is not found. Its open PRs are the Queue panel (R6),
// and the Inbox panel (R5) is the project's items of `GET /api/inbox`, read
// with it and again on each `inbox.changed` (ProjectPage.tsx; NCC-138), as is
// the Chats panel (R7, `GET /api/projects/:slug/chats`) on the Overview tab.
// Its Ideas tab reads `GET /api/projects/:slug/ideas` only while it shows,
// and an idea's page `GET /api/projects/:slug/ideas/:id` (R10, R11); an
// idea the server does not know is not found. Its Repositories tab reads
// `GET /api/projects/:slug/repositories` (increment two) with each GitHub
// repository's CI numbers and jobs and last drift check (Run check is
// `runRepositoryDrift`), and its open PRs from the project's read; its Architecture tab
// `GET /api/projects/:slug/architecture` and the shown scope's
// `.../architecture/:scope` (increment two, R9, R10), and its QA tab
// `GET /api/projects/:slug/qa` (increment three), each only while it shows.
// The Context drift panel (R9) reads the last check with it, as the folder layout's group (D01); Run check is
// `runDrift`. Each GitHub repository's group loads after the page paints (`readDriftGroup`).
// New project (increment four) reads the folder of a typed name (`readSlug`,
// `GET /api/projects/-/slug`) and sends `POST /api/projects` (`createProject`).
//
// A read or a pin that misses shows one short line by status ("Projects not
// read — the server answered 500"), and a list that misses shows no projects,
// never the sample ones. report() gets only a miss the server answered, as
// `ProjectsMissError` with the step, kind and status, never a name. A reply the
// contract refuses throws, for RouteError.
import {
  ArchitectureResponse,
  ArchitectureScopeResponse,
  type ArchitectureScopeState,
  DriftResponse,
  type DriftRun,
  ErrorBody,
  type ErrorKind,
  type Idea,
  IdeaDetailResponse,
  IdeasResponse,
  type LinearPriority,
  MakeFeatureResponse,
  MoveToLinearResponse,
  ProjectChatsResponse,
  ProjectDetailResponse,
  type ProjectDetailsRequest,
  ProjectDetailsResponse,
  type ProjectPull,
  ProjectsResponse,
  type ProjectSummary,
  type QaAnswer,
  type QaDraft,
  QaDraftId,
  type QaDraftRequest,
  QaDraftResponse,
  type QaItem,
  QaItemDetailResponse,
  QaItemResponse,
  QaListResponse,
  QaReviewResponse,
  QueueItemId,
  type QueuePull,
  QueueResponse,
  RepositoriesResponse,
  RepositoryCiResponse,
  RepositoryDriftResponse,
  SlugResponse,
} from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import { report } from '../../errors/reporter.ts'
import { api } from '../../lib/api.ts'
import { modelLabel } from '../../lib/modelLabel.ts'
import { InboxMissError, readInboxList } from '../../lib/inboxClient.ts'
import type { ScreenState } from '../../lib/screenState.ts'
import { folderKey, repositoryGroup, withGroups } from './driftGroups.ts'
import type {
  ContextDriftGroup,
  IdeaLink,
  IdeaPage,
  IdeaRow,
  ProjectArchitecture,
  ProjectCard,
  ProjectDrift,
  ProjectOverview,
  ProjectsData,
  ProjectsUi,
  RepositoryRow,
} from './types.ts'
import { splitIdeaBody } from './ideaBody.ts'
import { driftPartsOf, jobsOf } from './repositoryPanels.ts'

/** How long a read or a pin waits for the server, in ms, as the Artifacts reads do. */
const projectsTimeoutMs = 8000
/** How long Run check waits: more than the server's 60 s limit of a check, so a slow check is not a miss. */
const driftRunTimeoutMs = 75_000
// A create runs the setup helper and git in the brain, each with 30 s on the server (diskBrainWrites.ts).
const createTimeoutMs = 120_000

/** A request that missed: its error kind (or `unreachable`, `timeout`, `status`) and the HTTP status, if one came. */
type ProjectsMiss = {
  readonly kind: ErrorKind['kind'] | 'unreachable' | 'timeout' | 'status'
  readonly status: number | undefined
}

type ProjectsStep =
  | 'list'
  | 'pin'
  | 'park'
  | 'detail'
  | 'ideas'
  | 'idea'
  | 'repositories'
  | 'ci'
  | 'repositoryDrift'
  | 'runRepositoryDrift'
  | 'qa'
  | 'qaItem'
  | 'drift'
  | 'runDrift'
  | 'chats'
  | 'queue'
  | 'architecture'
  | 'diagram'
  | 'regenerate'
  | 'slug'
  | 'create'
  | 'update'
  | 'makeFeature'
  | 'queuePriority'
  | 'moveToLinear'
  | 'qaLaunch'
  | 'qaStop'
  | 'qaStopAll'
  | 'qaDraft'
  | 'qaReview'

/** A miss for report(): a stable name and, in its message, only the step, the kind and the status. */
class ProjectsMissError extends Error {
  constructor(step: ProjectsStep, miss: ProjectsMiss) {
    super(
      `A projects request missed: ${step} ${miss.kind}${miss.status === undefined ? '' : ` ${String(miss.status)}`}`,
    )
    this.name = 'ProjectsMissError'
  }
}

function reportMiss(step: ProjectsStep, miss: ProjectsMiss): void {
  if (miss.status !== undefined) report(new ProjectsMissError(step, miss), 'live')
}

type Answer = { readonly ok: boolean; readonly status: number; text: () => Promise<string> }

const readJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const timedOut = (signal: AbortSignal) =>
  signal.aborted && signal.reason instanceof DOMException && signal.reason.name === 'TimeoutError'

/** Sends one request with `timeoutMs` and gives the body text of a 2xx; another abort throws. */
async function send(
  call: (signal: AbortSignal) => Promise<Answer>,
  signal?: AbortSignal,
  timeoutMs = projectsTimeoutMs,
): Promise<Result<string, ProjectsMiss>> {
  const timeout = AbortSignal.timeout(timeoutMs)
  const both = signal === undefined ? timeout : AbortSignal.any([signal, timeout])
  try {
    const res = await call(both)
    const body = await res.text()
    if (res.ok) return ok(body)
    const error = ErrorBody.safeParse(readJson(body))
    return err({ kind: error.success ? error.data.error.kind : 'status', status: res.status })
  } catch (thrown) {
    if (timedOut(both)) return err({ kind: 'timeout', status: undefined })
    if (thrown instanceof TypeError && !both.aborted) return err({ kind: 'unreachable', status: undefined })
    throw thrown
  }
}

/** The line of a miss: what did not happen, then why, by status. */
const missLine = (lead: string, miss: ProjectsMiss) =>
  miss.status === undefined
    ? `${lead} — the server did not answer`
    : `${lead} — the server answered ${String(miss.status)}`

/** A card from the server's summary. */
const projectCard = (p: ProjectSummary): ProjectCard => ({
  slug: p.slug,
  name: p.name,
  purpose: p.purpose,
  icon: p.icon,
  pinned: p.pinned,
})

type ProjectsState = ScreenState<ProjectsData, ProjectsUi>

/** How long ago `iso` was at `now`, short, as the Inbox rows write it: "4m", "3h", "2d", "1w". */
function ageOf(iso: string, now: Date): string {
  const minutes = Math.max(1, Math.floor((now.getTime() - Date.parse(iso)) / 60_000))
  if (minutes < 60) return `${String(minutes)}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${String(hours)}h`
  const days = Math.floor(hours / 24)
  return days < 7 ? `${String(days)}d` : `${String(Math.floor(days / 7))}w`
}

export type ProjectInbox = { readonly inbox: ProjectOverview['inbox']; readonly count: number | undefined }

/**
 * The Inbox panel (R5): project `slug`'s items, as the Inbox page groups them, and the needs-you count. On a miss the
 * panel has no rows and the miss's line, and the count is undefined.
 */
export async function readProjectInbox(slug: string, signal?: AbortSignal): Promise<ProjectInbox> {
  const answer = await readInboxList('list', signal)
  if (!answer.ok) {
    if (answer.error.status !== undefined) report(new InboxMissError('list', answer.error), 'live')
    return {
      inbox: { needsYou: [], toReview: [], notRead: missLine('Inbox not read', answer.error) },
      count: undefined,
    }
  }
  const now = new Date()
  const row = (i: (typeof answer.value.items)[number]) => ({
    id: i.id,
    kind: i.kind,
    title: i.title,
    meta: slug,
    age: ageOf(i.createdAt, now),
  })
  const mine = answer.value.items.filter((i) => i.project === slug)
  const needsYou = mine.filter((i) => i.needsYou).map(row)
  // The Inbox page's To review (liveList.ts): not needing the owner and not snoozed. Since #559 a chat's item names
  // its pane's tagged project, so a done chat shows here.
  const toReview = mine.filter((i) => !i.needsYou && i.snoozedUntil === null).map(row)
  return { inbox: { needsYou, toReview }, count: answer.value.counts.needsYou }
}

/** The Context drift panel's words. */
const driftWords = {
  title: 'Context drift',
  scope: 'Folder layout and hooks.',
  run: 'Run check',
  running: 'Checking…',
} as const

/** The panel of the last run (null before the first) at `now`. A failed run's code stays in the server's log. */
function driftView(last: DriftRun | null, now: Date): ProjectDrift {
  if (last === null) return { ...driftWords, checked: 'Not checked yet', findings: [] }
  const fresh = now.getTime() - Date.parse(last.checkedAt) < 60_000
  const checked = fresh ? 'Checked just now' : `Checked ${ageOf(last.checkedAt, now)} ago`
  const findings = [...new Set(last.findings.map((f) => f.text))]
  if (last.result === 'findings') return { ...driftWords, checked, findings }
  const empty = last.result === 'clean' ? 'No drift found' : 'The check did not run'
  return { ...driftWords, checked, findings, empty }
}

/** The Context drift panel (R9): project `slug`'s last check; on a miss no check and the miss's line. */
async function readDrift(slug: string, signal?: AbortSignal): Promise<ProjectDrift> {
  const answer = await send(
    (init) => api.api.projects[':slug'].drift.$get({ param: { slug } }, { init: { signal: init } }),
    signal,
  )
  if (!answer.ok) {
    reportMiss('drift', answer.error)
    return { ...driftWords, findings: [], notRead: missLine('Drift not read', answer.error) }
  }
  return driftView(DriftResponse.parse(readJson(answer.value)).last, new Date())
}

/** Repository `repo`'s group of project `slug`'s Context drift panel: its last check, or the miss's line. */
export async function readDriftGroup(slug: string, repo: string, signal?: AbortSignal): Promise<ContextDriftGroup> {
  const read = await readRepositoryRun(slug, repo, signal)
  return read.ok ? repositoryGroup(repo, read.value) : repositoryGroup(repo, null, missLine('Not read', read.error))
}

/**
 * Runs the check of the repository of `shown`, its group as the panel shows it, and gives its new group; on a miss
 * the shown count and findings stay, with the miss's line in place of its meta.
 */
async function runDriftGroup(slug: string, shown: ContextDriftGroup): Promise<ContextDriftGroup> {
  const run = await postRepositoryRun(slug, shown.key)
  if (run.ok) return repositoryGroup(shown.key, run.value)
  const { key, title, count, findings } = shown
  return { key, title, count, findings, meta: missLine('Check not run', run.error) }
}

/** A Run check whose layout check missed: its line, and the group of each repository's run. */
export type DriftRunMiss = { readonly line: string; readonly groups: readonly ContextDriftGroup[] }

/**
 * Runs the layout check of project `slug` (Run check, R9) and, at once, the check of each repository of `shown`,
 * the panel's groups, and gives the panel of the runs. When the layout check misses, its line and each repository's
 * group, so the runs that answered still show. A repository whose run missed keeps its findings with its line.
 */
export async function runDrift(
  slug: string,
  shown: readonly ContextDriftGroup[] = [],
): Promise<Result<ProjectDrift, DriftRunMiss>> {
  const repos = shown.filter((g) => g.key !== folderKey)
  const [sent, groups] = await Promise.all([
    send(
      (signal) => api.api.projects[':slug'].drift.$post({ param: { slug }, json: {} }, { init: { signal } }),
      undefined,
      driftRunTimeoutMs,
    ),
    Promise.all(repos.map((g) => runDriftGroup(slug, g))),
  ])
  if (!sent.ok) {
    reportMiss('runDrift', sent.error)
    return err({ line: missLine('Check not run', sent.error), groups })
  }
  const view = driftView(DriftResponse.parse(readJson(sent.value)).last, new Date())
  return ok(
    withGroups(
      view,
      repos.map((g) => g.key),
      new Map(groups.map((g) => [g.key, g])),
    ),
  )
}

/**
 * Regenerate (R12): starts a run of `scope`'s diagram; the server answers 202 at once, and `architecture.changed`
 * tells its end. A run of another scope that goes is 409 (busy), which is no fault, so it is not reported.
 */
export async function regenerateArchitecture(slug: string, scope: string): Promise<Result<void, string>> {
  const sent = await send((signal) =>
    api.api.projects[':slug'].architecture[':scope'].regenerate.$post(
      { param: { slug, scope }, json: {} },
      { init: { signal } },
    ),
  )
  if (sent.ok) return ok(undefined)
  if (sent.error.status !== 409) reportMiss('regenerate', sent.error)
  return err(missLine('Not regenerated', sent.error))
}

export type ProjectChats = NonNullable<ProjectOverview['chats']>

/** The Chats panel (R7): `slug`'s tagged chats but shells (Workspaces links chat panes only), or the miss's line. */
export async function readProjectChats(slug: string, signal?: AbortSignal): Promise<ProjectChats> {
  const answer = await send(
    (init) => api.api.projects[':slug'].chats.$get({ param: { slug } }, { init: { signal: init } }),
    signal,
  )
  if (!answer.ok) {
    if (answer.error.kind !== 'not-found') reportMiss('chats', answer.error)
    return { rows: [], notRead: missLine('Chats not read', answer.error) }
  }
  const { chats } = ProjectChatsResponse.parse(readJson(answer.value))
  return {
    rows: chats.flatMap((c) =>
      c.kind === 'shell'
        ? []
        : {
            ...{ id: c.id, title: c.title, workspace: c.workspace.label, status: c.status, kind: c.kind },
            ...(c.model === null ? {} : { model: modelLabel(c.model) }),
            ...(c.contextUsed === null ? {} : { context: Math.round(c.contextUsed * 100) }),
            tags: c.tags.filter((t) => t.key !== 'project').map((t) => `${t.key}/${t.value}`),
          },
    ),
  }
}

const pullRow = (p: ProjectPull) => ({
  title: p.title,
  meta: `${p.repository}#${String(p.number)}`,
  status: p.status,
  repository: p.repository,
  number: p.number,
  url: p.url,
})

/** `state` with the server's projects in place of the sample ones, or with none and the miss's line. */
export async function withLiveProjects(
  state: ProjectsState,
  { signal }: { readonly signal?: AbortSignal | undefined } = {},
): Promise<ProjectsState> {
  const answer = await send((init) => api.api.projects.$get(undefined, { init: { signal: init } }), signal)
  if (!answer.ok) {
    reportMiss('list', answer.error)
    return {
      ...state,
      data: { ...state.data, projects: [], live: {}, notice: missLine('Projects not read', answer.error) },
    }
  }
  const { projects } = ProjectsResponse.parse(readJson(answer.value))
  return { ...state, data: { ...state.data, projects: projects.map(projectCard), live: {} } }
}

/** A Queue pull row (increment four, R11): PR details plus Linear issue or Local mark and owner chat. */
const queuePullRow = (item: QueuePull) => {
  const base = pullRow(item.pull)
  const prefix = item.kind === 'local' ? 'Local' : (item.issue ?? undefined)
  const parts = [prefix, base.meta, item.owner?.title].filter((part): part is string => part !== undefined)
  return {
    ...base,
    id: item.id,
    meta: parts.join(' · '),
    priority: item.priority,
    ...(item.issue === null ? {} : { issue: item.issue }),
    ...(item.kind === 'local' ? { local: true } : {}),
    ...(item.owner === null ? {} : { owner: item.owner.title }),
  }
}

/** Maps a live `QueueResponse` into the Overview Queue panel's view model. */
export function queuePanelOf(liveQueue: QueueResponse): ProjectOverview['queue'] {
  return {
    inProgress: liveQueue.inProgress.map(queuePullRow),
    ...(liveQueue.unread.length === 0 ? {} : { unread: `PRs not read: ${liveQueue.unread.join(', ')}` }),
    unreadRepositories: liveQueue.unread,
    upNext: liveQueue.upNext.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      priority: p.priority,
      openIssues: p.openIssues,
      issues: p.issues.map((i) => ({
        id: i.id,
        issue: i.issue,
        title: i.title,
        state: i.state,
        priority: i.priority,
      })),
    })),
    linear: liveQueue.linear,
  }
}

/** Reads `GET /api/projects/:slug/queue` for the live Overview Queue (R9–R11, R14); misses stay non-fatal. */
async function readProjectQueue(slug: string, signal?: AbortSignal): Promise<Result<QueueResponse, ProjectsMiss>> {
  const answer = await send(
    (init) => api.api.projects[':slug'].queue.$get({ param: { slug } }, { init: { signal: init } }),
    signal,
  )
  if (!answer.ok) {
    if (answer.error.kind !== 'not-found') reportMiss('queue', answer.error)
    return err(answer.error)
  }
  return ok(QueueResponse.parse(readJson(answer.value)))
}

/**
 * `state` with the server's project `slug` as its one card, open; with no card and the miss's line when the read
 * missed, or with no card when the server does not know the slug, so the loader says it is not found. With `chats`
 * false (the Ideas tab) it reads no chats: each chats read sends herdr list calls.
 */
export async function withLiveProject(
  state: ProjectsState,
  slug: string,
  { signal, chats: readChats = true }: { readonly signal?: AbortSignal | undefined; readonly chats?: boolean } = {},
): Promise<ProjectsState> {
  const [answer, inbox, drift, chats, liveQueue] = await Promise.all([
    send((init) => api.api.projects[':slug'].$get({ param: { slug } }, { init: { signal: init } }), signal),
    readProjectInbox(slug, signal),
    readDrift(slug, signal),
    readChats ? readProjectChats(slug, signal) : undefined,
    readChats ? readProjectQueue(slug, signal) : undefined,
  ])
  const ui = { ...state.ui, open: slug }
  if (!answer.ok) {
    if (answer.error.kind === 'not-found') return { ...state, ui, data: { ...state.data, projects: [], live: {} } }
    reportMiss('detail', answer.error)
    const notice = missLine('Project not read', answer.error)
    return { ...state, ui, data: { ...state.data, projects: [], live: {}, notice } }
  }
  const { project, repositories, queue } = ProjectDetailResponse.parse(readJson(answer.value))
  // Only a GitHub repository has a snapshot to check.
  const repos = repositories.filter((r) => r.github !== null).map((r) => r.id)
  const queuePanel =
    liveQueue?.ok === true
      ? queuePanelOf(liveQueue.value)
      : {
          inProgress: queue.inProgress.map(pullRow),
          ...(queue.unread.length === 0 ? {} : { unread: `PRs not read: ${queue.unread.join(', ')}` }),
          unreadRepositories: queue.unread,
          ...(liveQueue !== undefined && !liveQueue.ok && liveQueue.error.kind !== 'not-found'
            ? { notRead: missLine('Queue not read', liveQueue.error) }
            : {}),
        }
  const overview = {
    inbox: inbox.inbox,
    queue: queuePanel,
    drift: withGroups(drift, repos),
    ...(chats === undefined ? {} : { chats }),
  }
  return { ...state, ui, data: { ...state.data, projects: [projectCard(project)], live: {}, overview } }
}

/** The day of `iso` as the Ideas frames write it (D08 262:2): "Today", else "23 Nov", in the device's time zone. */
function dayOf(iso: string, now: Date): string {
  const day = new Date(iso)
  if (day.toDateString() === now.toDateString()) return 'Today'
  return day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

const ideaRow = (i: Idea, now: Date): IdeaRow => ({
  id: i.id,
  title: i.title,
  summary: i.summary,
  tags: i.tags,
  kind: i.kind,
  state: i.state,
  updated: dayOf(i.updated, now),
})

/** A day as an idea's page words it, such as "23 Nov" (D09's "from your chat on 23 Nov"), in the reader's time zone. */
const sourceDayOf = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(iso))

/** A link as the Links panel shows it: a decision's or a feature's ref before its title ("d-112 Push and machine load"). */
const ideaLink = (link: IdeaDetailResponse['links'][number]): IdeaLink =>
  link.idea === null
    ? { kind: link.kind, title: link.ref === null ? link.title : `${link.ref} ${link.title}` }
    : { kind: link.kind, title: link.title, ideaId: link.idea }

/**
 * An idea's page from its detail (R11; d-135, D09): its row, its text less its Open questions list, that list's
 * items, its file, where it came from with the day it was made, and the records its text links to.
 */
const ideaPage = (read: IdeaDetailResponse, now: Date): IdeaPage => {
  const body = splitIdeaBody(read.body)
  const source =
    read.source === null
      ? undefined
      : read.created === null
        ? { kind: read.source }
        : { kind: read.source, day: sourceDayOf(read.created) }
  return {
    row: ideaRow(read.idea, now),
    body: body.text,
    questions: body.questions,
    file: read.file,
    ...(source === undefined ? {} : { source }),
    links: read.links.map(ideaLink),
  }
}

/**
 * `state` with project `slug`'s Ideas tab (R10), or with the idea `idea`'s page (R11) when it is set. A list that
 * misses shows no rows and its line; an idea the server does not know keeps `ui.idea` with no page, so the loader
 * says it is not found, and another miss shows the list's place with the miss's line.
 */
export async function withLiveIdeas(
  state: ProjectsState,
  slug: string,
  idea: string | undefined,
  { signal }: { readonly signal?: AbortSignal | undefined } = {},
): Promise<ProjectsState> {
  const now = new Date()
  if (idea !== undefined) {
    const answer = await send(
      (init) => api.api.projects[':slug'].ideas[':id'].$get({ param: { slug, id: idea } }, { init: { signal: init } }),
      signal,
    )
    if (answer.ok) {
      const read = IdeaDetailResponse.parse(readJson(answer.value))
      return {
        ...state,
        ui: { ...state.ui, idea },
        data: { ...state.data, idea: ideaPage(read, now) },
      }
    }
    if (answer.error.kind === 'not-found') return { ...state, ui: { ...state.ui, idea } }
    reportMiss('idea', answer.error)
    return { ...state, data: { ...state.data, ideas: { rows: [], notRead: missLine('Idea not read', answer.error) } } }
  }
  const answer = await send(
    (init) => api.api.projects[':slug'].ideas.$get({ param: { slug } }, { init: { signal: init } }),
    signal,
  )
  if (!answer.ok) {
    reportMiss('ideas', answer.error)
    return { ...state, data: { ...state.data, ideas: { rows: [], notRead: missLine('Ideas not read', answer.error) } } }
  }
  const { ideas } = IdeasResponse.parse(readJson(answer.value))
  return { ...state, data: { ...state.data, ideas: { rows: ideas.map((i) => ideaRow(i, now)) } } }
}

/**
 * The project's Repositories tab (increment two, R2, R8) from `GET /api/projects/:slug/repositories`, in
 * `project.yaml` order; a part the server could not read stays named in `unread`, and a miss gives its line.
 */
export async function withLiveRepositories(
  state: ProjectsState,
  slug: string,
  { signal }: { readonly signal?: AbortSignal | undefined } = {},
): Promise<ProjectsState> {
  const answer = await send(
    (init) => api.api.projects[':slug'].repositories.$get({ param: { slug } }, { init: { signal: init } }),
    signal,
  )
  if (!answer.ok) {
    reportMiss('repositories', answer.error)
    const notRead = missLine('Repositories not read', answer.error)
    return { ...state, data: { ...state.data, repositories: { rows: [], notRead } } }
  }
  const { repositories } = RepositoriesResponse.parse(readJson(answer.value))
  const now = new Date()
  // Each repository's Open PRs panel (d-135) from the project's open PRs, which the project's read gave.
  const queue = state.data.overview?.queue
  const pullsOf = (repo: string, unread: readonly string[]) => ({
    rows: (queue?.inProgress ?? []).flatMap((p) =>
      p.repository === repo && p.number !== undefined
        ? [{ title: p.title, number: p.number, status: p.status, url: p.url }]
        : [],
    ),
    ...(unread.includes('pulls') || (queue?.unreadRepositories ?? []).includes(repo) ? { notRead: true } : {}),
  })
  const rows = await Promise.all(
    repositories.map(async (r) => ({
      id: r.id,
      role: r.role,
      github: r.github,
      visibility: r.visibility,
      release: r.release?.tag ?? null,
      openPulls: r.openPulls,
      worktrees: r.worktrees,
      unread: r.unread,
      ...(r.github === null
        ? {}
        : { pulls: pullsOf(r.id, r.unread), ...(await readRepositoryNumbers(slug, r.id, now, signal)) }),
    })),
  )
  return { ...state, data: { ...state.data, repositories: { rows } } }
}

/** The shown scope's caption (R10): its view, the diagram's commit (7 characters) and its day; null with none. */
function captionOf(state: ArchitectureScopeState, view: string | undefined, words: ProjectsData['page']['arch']) {
  if (state.commit === null || state.generatedAt === null || view === undefined) return null
  return words.caption
    .replace('{view}', view)
    .replace('{commit}', state.commit.slice(0, 7))
    .replace('{date}', state.generatedAt.slice(0, 10))
}

/**
 * The project's Architecture tab (increment two, R9, R10): the scopes of `GET /api/projects/:slug/architecture`
 * as chips (System, then each repository), and the shown scope's kept diagram from `.../architecture/:scope`. A
 * scope the list does not have shows the first one; a miss of either read gives its line.
 */
export async function withLiveArchitecture(
  state: ProjectsState,
  slug: string,
  scope: string | undefined,
  { signal }: { readonly signal?: AbortSignal | undefined } = {},
): Promise<ProjectsState> {
  const words = state.data.page.arch
  const missed = (step: 'architecture' | 'diagram', miss: ProjectsMiss, chips: ProjectArchitecture['chips']) => {
    reportMiss(step, miss)
    const line = missLine(step === 'architecture' ? 'Architecture not read' : 'Diagram not read', miss)
    const architecture = { chips, scope: scope ?? '@system', title: '', caption: null, running: false, model: null }
    return { ...state, data: { ...state.data, architecture: { ...architecture, notRead: line } } }
  }
  const list = await send(
    (init) => api.api.projects[':slug'].architecture.$get({ param: { slug } }, { init: { signal: init } }),
    signal,
  )
  if (!list.ok) return missed('architecture', list.error, [])
  const { scopes } = ArchitectureResponse.parse(readJson(list.value))
  const chips = scopes.map((s) => ({ value: s.scope, label: s.scope === '@system' ? words.system : s.scope }))
  const shown = scopes.find((s) => s.scope === scope) ?? scopes[0]
  if (shown === undefined) return missed('architecture', { kind: 'status', status: undefined }, chips)
  const one = await send(
    (init) =>
      api.api.projects[':slug'].architecture[':scope'].$get(
        { param: { slug, scope: shown.scope } },
        { init: { signal: init } },
      ),
    signal,
  )
  if (!one.ok) return missed('diagram', one.error, chips)
  const read = ArchitectureScopeResponse.parse(readJson(one.value))
  const view = read.model === null ? undefined : words.views[read.model.view]
  const architecture = {
    chips,
    scope: read.state.scope,
    title: read.state.title,
    caption: captionOf(read.state, view, words),
    running: read.state.running,
    model: read.model,
    // A run the server took (202) can still fail, as every System run does until it is built; only a good run clears it.
    ...(read.state.failed === null
      ? {}
      : {
          failed: words.failed
            .replace('{code}', read.state.failed.code)
            .replace('{date}', read.state.failed.at.slice(0, 10)),
        }),
  }
  return { ...state, data: { ...state.data, architecture } }
}

/** How old a CI read may be before its row says "as of" (the contract's 10 minutes). */
const ciFreshMs = 10 * 60_000

/**
 * Repository `repo`'s kept CI numbers (`GET /api/projects/:slug/repositories/:repo/ci`, R4): null when not read or
 * when the read misses, `runs` null while the server's first read runs. The page reads them again on each
 * `projects.changed`, which follows a CI read's end (ProjectPage.tsx).
 */
async function readRepositoryCi(slug: string, repo: string, now: Date, signal: AbortSignal | undefined) {
  const answer = await send(
    (init) =>
      api.api.projects[':slug'].repositories[':repo'].ci.$get({ param: { slug, repo } }, { init: { signal: init } }),
    signal,
  )
  if (!answer.ok) {
    reportMiss('ci', answer.error)
    return { ci: null, jobs: null }
  }
  const { ci, readAt, reading } = RepositoryCiResponse.parse(readJson(answer.value))
  if (ci === null)
    return reading
      ? { ci: { runs: null, runMinutes: null, merge: null, asOf: null }, jobs: 'reading' as const }
      : { ci: null, jobs: null }
  const old = readAt !== null && now.getTime() - Date.parse(readAt) > ciFreshMs
  const merge = { medianHours: ci.merge.medianHours, p90Hours: ci.merge.p90Hours }
  return {
    ci: { runs: ci.runs, runMinutes: ci.runMinutes, merge, asOf: old ? ageOf(readAt, now) : null },
    jobs: jobsOf(ci),
  }
}

/** Repository `repo`'s last `agents-md` run (null before the first), or the miss, which it reports. */
async function readRepositoryRun(slug: string, repo: string, signal: AbortSignal | undefined) {
  const answer = await send(
    (init) =>
      api.api.projects[':slug'].repositories[':repo'].drift.$get({ param: { slug, repo } }, { init: { signal: init } }),
    signal,
  )
  if (!answer.ok) {
    reportMiss('repositoryDrift', answer.error)
    return err(answer.error)
  }
  return ok(RepositoryDriftResponse.parse(readJson(answer.value)).last)
}

/**
 * Repository `repo`'s last drift check (`GET /api/projects/:slug/repositories/:repo/drift`, R7): the tile's findings,
 * `unchecked` before the first, `failed` when it did not run, or null when the read misses, and the panel's groups or
 * the miss's line.
 */
async function readRepositoryDrift(
  slug: string,
  repo: string,
  now: Date,
  signal: AbortSignal | undefined,
): Promise<Pick<RepositoryRow, 'drift' | 'driftCheck'>> {
  const read = await readRepositoryRun(slug, repo, signal)
  if (!read.ok) return { drift: null, driftCheck: { groups: [], notRead: missLine('Drift not read', read.error) } }
  return driftPartsOf(read.value, now, (iso) => ageOf(iso, now))
}

/**
 * Runs the `agents-md` check of repository `repo`'s snapshot (Run check, R7;
 * `POST /api/projects/:slug/repositories/:repo/drift`), which answers when the check ends, and gives the tile and
 * the panel of its run, or the miss's line.
 */
export async function runRepositoryDrift(
  slug: string,
  repo: string,
): Promise<Result<Pick<RepositoryRow, 'drift' | 'driftCheck'>, string>> {
  const run = await postRepositoryRun(slug, repo)
  if (!run.ok) return err(missLine('Check not run', run.error))
  const now = new Date()
  return ok(driftPartsOf(run.value, now, (iso) => ageOf(iso, now)))
}

/**
 * Runs repository `repo`'s `agents-md` check (`POST /api/projects/:slug/repositories/:repo/drift`), which answers
 * when the check ends: its run, or the miss, which it reports.
 */
async function postRepositoryRun(slug: string, repo: string) {
  const sent = await send(
    (signal) =>
      api.api.projects[':slug'].repositories[':repo'].drift.$post(
        { param: { slug, repo }, json: {} },
        { init: { signal } },
      ),
    undefined,
    driftRunTimeoutMs,
  )
  if (!sent.ok) {
    reportMiss('runRepositoryDrift', sent.error)
    return err(sent.error)
  }
  return ok(RepositoryDriftResponse.parse(readJson(sent.value)).last)
}

/** A GitHub repository's card numbers: its CI numbers and its last drift check, read side by side. */
async function readRepositoryNumbers(slug: string, repo: string, now: Date, signal: AbortSignal | undefined) {
  const [ci, drift] = await Promise.all([
    readRepositoryCi(slug, repo, now, signal),
    readRepositoryDrift(slug, repo, now, signal),
  ])
  return { ...ci, ...drift }
}

/**
 * `state` with the QA item `issue`'s page (d-135) from `GET /api/projects/:slug/qa/:issue`. An issue the server does
 * not list keeps `ui.qa` with no page, so the loader says it is not found; another miss shows the QA tab's place
 * with its line.
 */
export async function withLiveQaItem(
  state: ProjectsState,
  slug: string,
  issue: string,
  { signal }: { readonly signal?: AbortSignal | undefined } = {},
): Promise<ProjectsState> {
  const answer = await send(
    (init) => api.api.projects[':slug'].qa[':issue'].$get({ param: { slug, issue } }, { init: { signal: init } }),
    signal,
  )
  const ui = { ...state.ui, qa: issue }
  if (answer.ok)
    return { ...state, ui, data: { ...state.data, qaItem: QaItemDetailResponse.parse(readJson(answer.value)) } }
  if (answer.error.kind === 'not-found') return { ...state, ui }
  reportMiss('qaItem', answer.error)
  return {
    ...state,
    ui,
    data: { ...state.data, qa: { rows: [], notRead: missLine('QA item not read', answer.error) } },
  }
}

/** The project's QA tab (increment three, R2 to R4) from `GET /api/projects/:slug/qa`; a miss gives its line. */
export async function withLiveQa(
  state: ProjectsState,
  slug: string,
  { signal }: { readonly signal?: AbortSignal | undefined } = {},
): Promise<ProjectsState> {
  const answer = await send(
    (init) => api.api.projects[':slug'].qa.$get({ param: { slug } }, { init: { signal: init } }),
    signal,
  )
  if (!answer.ok) {
    reportMiss('qa', answer.error)
    return { ...state, data: { ...state.data, qa: { rows: [], notRead: missLine('QA items not read', answer.error) } } }
  }
  const { items } = QaListResponse.parse(readJson(answer.value))
  return { ...state, data: { ...state.data, qa: { rows: items, readAt: new Date().toISOString() } } }
}

/**
 * Parks the idea `id` of the project `slug`, or reopens it (`PUT /api/projects/:slug/ideas/:id/state`, R17); a miss
 * gives its line. The page then reads the idea again.
 */
export async function setIdeaState(slug: string, id: string, state: 'parked' | 'open'): Promise<Result<void, string>> {
  const sent = await send((signal) =>
    api.api.projects[':slug'].ideas[':id'].state.$put({ param: { slug, id }, json: { state } }, { init: { signal } }),
  )
  if (sent.ok) return ok(undefined)
  reportMiss('park', sent.error)
  return err(missLine(state === 'parked' ? 'Not parked' : 'Not reopened', sent.error))
}

/** Pins or unpins the project `slug` (`PUT /api/projects/:slug/pin`); a miss gives its line. */
export async function pinProject(slug: string, pinned: boolean): Promise<Result<void, string>> {
  const sent = await send((signal) =>
    api.api.projects[':slug'].pin.$put({ param: { slug }, json: { pinned } }, { init: { signal } }),
  )
  if (sent.ok) return ok(undefined)
  reportMiss('pin', sent.error)
  return err(missLine(pinned ? 'Not pinned' : 'Not unpinned', sent.error))
}

/** The line under New project's name (R2, R3): "Folder: <slug>" when `free`, else why the name cannot be made. */
export type SlugCheck = { readonly line: string; readonly free: boolean }

/** The folder of the typed `name` and whether it is free (`GET /api/projects/-/slug`); a miss gives its line. */
export async function readSlug(name: string): Promise<SlugCheck> {
  const answer = await send((signal) => api.api.projects['-'].slug.$get({ query: { name } }, { init: { signal } }))
  if (!answer.ok) {
    reportMiss('slug', answer.error)
    return { line: missLine('Folder not checked', answer.error), free: false }
  }
  const { slug, free } = SlugResponse.parse(readJson(answer.value))
  if (slug === null) return { line: 'This name gives no folder name', free: false }
  return free ? { line: `Folder: ${slug}`, free } : { line: `Folder: ${slug} is taken by another project`, free }
}

/** A create that missed: its line, and `unknown` when no answer came, so the project may exist. */
export type CreateMiss = { readonly line: string; readonly unknown: boolean }

/** Makes a project (`POST /api/projects`, R6): its slug on a 201, else the miss's line by kind. */
export async function createProject(details: ProjectDetailsRequest): Promise<Result<string, CreateMiss>> {
  const sent = await send(
    (signal) => api.api.projects.$post({ json: details }, { init: { signal } }),
    undefined,
    createTimeoutMs,
  )
  if (sent.ok) return ok(ProjectDetailsResponse.parse(readJson(sent.value)).project.slug)
  const known = (line: string) => err({ line, unknown: false })
  if (sent.error.kind === 'project-not-ready') return known('Not created — a project folder has this name')
  if (sent.error.kind === 'brain-busy') return known('Not created — the brain is busy; try again in a moment')
  if (sent.error.kind === 'invalid-input') return known('Not created — check the name and the description')
  reportMiss('create', sent.error)
  if (sent.error.kind === 'timeout' || sent.error.kind === 'unreachable')
    return err({ line: 'Not known if created — the folder line under Name is read again', unknown: true })
  return known(missLine('Not created', sent.error))
}

/** Updates a project's name, purpose and icon (`PATCH /api/projects/:slug`, R8). */
export async function updateProject(slug: string, details: ProjectDetailsRequest): Promise<Result<string, string>> {
  const sent = await send(
    (signal) => api.api.projects[':slug'].$patch({ param: { slug }, json: details }, { init: { signal } }),
    undefined,
    createTimeoutMs,
  )
  if (sent.ok) return ok(ProjectDetailsResponse.parse(readJson(sent.value)).project.slug)
  if (sent.error.kind === 'brain-busy') return err('Not saved — the brain is busy; try again in a moment')
  if (sent.error.kind === 'invalid-input') return err('Not saved — check the name and the description')
  reportMiss('update', sent.error)
  return err(missLine('Not saved', sent.error))
}

/** Promotes an idea record to a feature (`POST /api/projects/:slug/ideas/:id/feature`, R15, R16). */
export async function makeIdeaFeature(slug: string, id: string): Promise<Result<string, string>> {
  const sent = await send(
    (signal) =>
      api.api.projects[':slug'].ideas[':id'].feature.$post({ param: { slug, id }, json: {} }, { init: { signal } }),
    undefined,
    createTimeoutMs,
  )
  if (sent.ok) return ok(MakeFeatureResponse.parse(readJson(sent.value)).feature)
  if (sent.error.kind === 'brain-busy') return err('Feature not created — the brain is busy; try again in a moment')
  if (sent.error.kind === 'project-not-ready')
    return err('Feature not created — project has no product/features/ folder or idea already links a feature')
  reportMiss('makeFeature', sent.error)
  return err(missLine('Feature not created', sent.error))
}

/** Sets a Queue item's priority (`PUT /api/projects/:slug/queue/priority`, R12) and returns the fresh Queue panel. */
export async function setQueuePriority(
  slug: string,
  item: string,
  priority: LinearPriority,
): Promise<Result<ProjectOverview['queue'], string>> {
  const sent = await send((signal) =>
    api.api.projects[':slug'].queue.priority.$put(
      { param: { slug }, json: { item: QueueItemId.parse(item), priority } },
      { init: { signal } },
    ),
  )
  if (sent.ok) return ok(queuePanelOf(QueueResponse.parse(readJson(sent.value))))
  reportMiss('queuePriority', sent.error)
  return err(missLine('Priority not saved', sent.error))
}

/** Moves a local PR item into Linear Triage (`POST /api/projects/:slug/queue/local/:item/linear`, R13). */
export async function moveQueueItemToLinear(slug: string, item: string): Promise<Result<string, string>> {
  const sent = await send((signal) =>
    api.api.projects[':slug'].queue.local[':item'].linear.$post(
      { param: { slug, item }, json: {} },
      { init: { signal } },
    ),
  )
  if (sent.ok) return ok(MoveToLinearResponse.parse(readJson(sent.value)).issue)
  if (sent.error.kind === 'project-not-ready') return err('Not moved — No Linear team in project.yaml')
  reportMiss('moveToLinear', sent.error)
  return err(missLine('Not moved to Linear', sent.error))
}

const qaLaunchTimeoutMs = 190_000

/** Starts a QA build for `issue` (`POST /api/projects/:slug/qa/:issue/launch`, R7). */
export async function launchQaItem(slug: string, issue: string): Promise<Result<QaItem, string>> {
  const sent = await send(
    (signal) =>
      api.api.projects[':slug'].qa[':issue'].launch.$post({ param: { slug, issue }, json: {} }, { init: { signal } }),
    undefined,
    qaLaunchTimeoutMs,
  )
  if (sent.ok) return ok(QaItemResponse.parse(readJson(sent.value)).item)
  if (sent.error.kind === 'qa-not-ready')
    return err('Launch unavailable — check PR checks, launch limit (max 2), or launch method')
  reportMiss('qaLaunch', sent.error)
  return err(missLine('Not launched', sent.error))
}

/** Stops a running QA build for `issue` (`POST /api/projects/:slug/qa/:issue/stop`, R8). */
export async function stopQaItem(slug: string, issue: string): Promise<Result<QaItem, string>> {
  const sent = await send(
    (signal) =>
      api.api.projects[':slug'].qa[':issue'].stop.$post({ param: { slug, issue }, json: {} }, { init: { signal } }),
    undefined,
    35_000,
  )
  if (sent.ok) return ok(QaItemResponse.parse(readJson(sent.value)).item)
  reportMiss('qaStop', sent.error)
  return err(missLine('Not stopped', sent.error))
}

/** Stops all running QA builds for the project (`POST /api/projects/:slug/qa/stop`, R8). */
export async function stopAllQaItems(slug: string): Promise<Result<QaItem[], string>> {
  const sent = await send(
    (signal) => api.api.projects[':slug'].qa.stop.$post({ param: { slug }, json: {} }, { init: { signal } }),
    undefined,
    35_000,
  )
  if (sent.ok) return ok(QaListResponse.parse(readJson(sent.value)).items)
  reportMiss('qaStopAll', sent.error)
  return err(missLine('Not stopped', sent.error))
}

/** Saves or updates a QA review draft (`PUT /api/projects/:slug/qa/:issue/drafts/:draft`, R13). */
export async function saveQaDraft(
  slug: string,
  issue: string,
  draftId: string,
  draft: QaDraftRequest,
): Promise<Result<QaDraft, string>> {
  const parsedId = QaDraftId.parse(draftId)
  const sent = await send((signal) =>
    api.api.projects[':slug'].qa[':issue'].drafts[':draft'].$put(
      { param: { slug, issue, draft: parsedId }, json: draft },
      { init: { signal } },
    ),
  )
  if (sent.ok) return ok(QaDraftResponse.parse(readJson(sent.value)).draft)
  reportMiss('qaDraft', sent.error)
  return err(missLine('Draft not saved', sent.error))
}

/** Deletes a QA review draft (`DELETE /api/projects/:slug/qa/:issue/drafts/:draft`, R13). */
export async function deleteQaDraft(slug: string, issue: string, draftId: string): Promise<Result<void, string>> {
  const parsedId = QaDraftId.parse(draftId)
  const sent = await send((signal) =>
    api.api.projects[':slug'].qa[':issue'].drafts[':draft'].$delete(
      { param: { slug, issue, draft: parsedId } },
      { init: { signal } },
    ),
  )
  if (sent.ok) return ok(undefined)
  reportMiss('qaDraft', sent.error)
  return err(missLine('Draft not deleted', sent.error))
}

/** Submits the QA review (`POST /api/projects/:slug/qa/:issue/review`, R14). */
export async function submitQaReview(
  slug: string,
  issue: string,
  answer: QaAnswer,
): Promise<Result<{ readonly posted: number; readonly prompted: boolean }, string>> {
  const sent = await send(
    (signal) =>
      api.api.projects[':slug'].qa[':issue'].review.$post(
        { param: { slug, issue }, json: { answer } },
        { init: { signal } },
      ),
    undefined,
    30_000,
  )
  if (sent.ok) return ok(QaReviewResponse.parse(readJson(sent.value)))
  reportMiss('qaReview', sent.error)
  return err(missLine('Review not submitted', sent.error))
}
