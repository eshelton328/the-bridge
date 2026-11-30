// The Projects page's view models, display-ready, each from its Zod schema.
import {
  ArchitectureModel,
  ChatStatus,
  QaItem,
  QaItemDetailResponse,
  QaPhase,
  QaStatus,
  QaWorktree,
} from '@bridge/contract'
import { z } from 'zod'

/** One card of the Projects home (R2): the project's tile, name and purpose, and whether the owner pinned it (R3). */
export const ProjectCard = z.object({
  /** The project's folder name under the brain's `projects/`, as the server names it. */
  slug: z.string().min(1),
  name: z.string().min(1),
  purpose: z.string(),
  /** A library icon's name the owner set; null draws the name's first letter (blocks/ProjectTile.tsx). */
  icon: z.string().nullable(),
  /** Pinned first, with the pin after the name (D10's NCC-1701). */
  pinned: z.boolean(),
})
export type ProjectCard = z.infer<typeof ProjectCard>

/** The words of a card's ⋯ menu (D10): Pin to top, its undo on a pinned card, and Edit details. */
export const ProjectMenuWords = z.object({
  /** The ⋯ button's accessible name; `{name}` is the project's name. */
  label: z.string(),
  pin: z.string(),
  unpin: z.string(),
  edit: z.string(),
})
export type ProjectMenuWords = z.infer<typeof ProjectMenuWords>

/** The Ideas tab's sorts (NCC-132 AC1): Updated is the server's order. */
export const IdeaSort = z.enum(['updated', 'title', 'kind', 'state'])
export type IdeaSort = z.infer<typeof IdeaSort>

/** The Ideas tab's search, tag chips, sort and page, kept while an idea's page shows so Back to Ideas returns to them. */
export const IdeasView = z.object({
  query: z.string(),
  tags: z.array(z.string()),
  sort: IdeaSort,
  dir: z.enum(['asc', 'desc']),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
})
export type IdeasView = z.infer<typeof IdeasView>

/**
 * A link on an idea's page (d-135, D09): a brain record that the idea's text links to, with its kind and its title as
 * the row shows it ("d-112 Push and machine load"), and for an idea its ID, which opens that idea's page. A decision
 * or a feature has no page in the app yet.
 */
export const IdeaLink = z.object({
  kind: z.enum(['idea', 'decision', 'feature']),
  title: z.string().min(1),
  ideaId: z.string().min(1).optional(),
})
export type IdeaLink = z.infer<typeof IdeaLink>

/** Where an idea came from (d-135, D09's "from your chat on 23 Nov"): the kind of source and the day, when known. */
const IdeaSource = z.object({
  kind: z.enum(['chat', 'capture', 'inbox', 'other']),
  day: z.string().min(1).optional(),
})

/** The words of a project's page (R4): its back row, Quick chat and the tabs of increment one (d-133). */
export const ProjectPageWords = z.object({
  back: z.string(),
  /** The back button's accessible name, such as "Back to Projects". */
  backLabel: z.string(),
  quickChat: z.string(),
  /** The tab list's accessible name. */
  tabs: z.string(),
  overview: z.string(),
  ideas: z.string(),
  repositories: z.string(),
  architecture: z.string(),
  /** Quick chat's words (R8). */
  message: z.string(),
  retry: z.string(),
  /** The Overview's panels (R5, R6): headings, group names and the PR pills by status. */
  panels: z.record(z.enum(['inbox', 'queue', 'needsYou', 'toReview', 'inProgress']), z.string()),
  pulls: z.record(z.enum(['draft', 'ciFailed', 'ciRunning', 'inReview']), z.string()),
  /** Each Inbox kind's word, the name of its row's kind tile for assistive tech. */
  kinds: z.record(z.enum(['approval', 'question', 'review', 'action']), z.string()),
  /** The Ideas tab and an idea's page (R10, R11): the back row to the list, the empty list, each kind and state. */
  ideaBack: z.string(),
  ideaBackLabel: z.string(),
  /** The idea page's button that starts a chat about the idea (NCC-132 AC2). */
  ideaChat: z.string(),
  /**
   * An idea's page (d-135, D09): Make a feature (increment four, which does nothing yet), Park and Reopen (R17), the Open questions
   * and Links panels' titles, each link kind's word, each source's words and the source with its day (`{source}`,
   * `{day}`), and the tags' name for assistive tech.
   */
  ideaPage: z.object({
    makeFeature: z.string(),
    park: z.string(),
    /** The Park button's word on a Parked idea. */
    reopen: z.string(),
    questions: z.string(),
    links: z.string(),
    linkKinds: z.record(IdeaLink.shape.kind, z.string()),
    sources: z.record(IdeaSource.shape.kind, z.string()),
    sourceDay: z.string(),
    tags: z.string(),
    /** Why a control the frames draw is off: the app cannot run it yet (NCC-199, NCC-201). */
    notBuilt: z.object({ actions: z.string(), link: z.string() }),
  }),
  noIdeas: z.string(),
  ideaKinds: z.record(z.enum(['idea', 'proposal', 'audit']), z.string()),
  ideaStates: z.record(z.enum(['open', 'in-design', 'needs-you', 'decided', 'parked']), z.string()),
  /** The Ideas tab's table (NCC-132 AC1): the search, the tag chips' name, the heads (each sort's and Tags) and the line when no idea matches. */
  ideaTools: z.object({
    search: z.string(),
    chips: z.string(),
    /** New idea, off until increment four, and the reason its tooltip gives. */
    newIdea: z.string(),
    newIdeaLater: z.string(),
    sorts: z.record(IdeaSort, z.string()),
    tags: z.string(),
    noMatch: z.string(),
  }),
  /**
   * The Chats panel (R7): its heading, the line with no chat and each status's pill word, as Workspaces words it;
   * the search's name, the chip row's name and the line when no chat matches.
   */
  chats: z.object({
    title: z.string(),
    none: z.string(),
    statuses: z.record(ChatStatus, z.string()),
    search: z.string(),
    chips: z.string(),
    noMatch: z.string(),
    /** The search's clear button and the line beside the heading ("Tags come from herdr ncc-tags"). */
    clear: z.string(),
    note: z.string(),
    columns: z.record(z.enum(['chat', 'model', 'context', 'tags', 'status']), z.string()),
    /** Each agent's name, the mark's `title`: on a tablet no Model column shows, so the mark alone names the agent. */
    agents: z.record(z.enum(['claude', 'agy', 'codex']), z.string()),
  }),
  /**
   * The Repositories tab (increment two, R2, R8): the empty list, each visibility, the worktree count with `{n}` and
   * the line of a part not read.
   */
  noRepositories: z.string(),
  visibility: z.record(z.enum(['public', 'private', 'internal']), z.string()),
  counts: z.record(z.enum(['worktree', 'worktrees']), z.string()),
  unread: z.record(z.enum(['about', 'worktrees']), z.string()),
  /**
   * A repository's CI read (R4): the read's age when it is older than 10 minutes (`{age}`), no finished run (runs
   * that did not end or were cancelled do not count), the first read and a read that missed.
   */
  ci: z.object({
    asOf: z.string(),
    none: z.string(),
    reading: z.string(),
    notRead: z.string(),
  }),
  /** A repository card's head (d-135): its link to GitHub, in full and on the phone. */
  repository: z.object({ github: z.string(), githubShort: z.string() }),
  /**
   * A repository card's panels (d-135): Open PRs (each status's pill word), CI jobs (the chart's name, a bar's
   * minutes `{n}`, the line of the jobs not drawn `{n}`, `{max}`, of the runs the medians come from `{n}` and, where
   * no CI run time tile shows, of a run's minutes `{n}`) and Context drift (Run check and a group's `{n}` findings).
   */
  repoPanels: z.object({
    pulls: z.string(),
    noPulls: z.string(),
    pullsNotRead: z.string(),
    statuses: z.record(z.enum(['draft', 'ciFailed', 'ciRunning', 'inReview']), z.string()),
    jobs: z.string(),
    chart: z.string(),
    minutes: z.string(),
    more: z.string(),
    moreOne: z.string(),
    medians: z.string(),
    mediansOne: z.string(),
    runTakes: z.string(),
    noJobs: z.string(),
    jobsNotRead: z.string(),
    drift: z.string(),
    run: z.string(),
    running: z.string(),
    finding: z.string(),
    findings: z.string(),
  }),
  /**
   * A repository card's stat tiles (d-135): each label, value (`{n}`) and caption (`{green}`, `{finished}`,
   * `{p90}`); `none` is the value of a figure read with nothing to count, under the line that says why
   * (`noMerge`, `noGreen`, `noCheck`, `checkFailed`), and `notRead` the value of one not read.
   */
  stats: z.object({
    passRate: z.string(),
    passRuns: z.string(),
    mergeTime: z.string(),
    hours: z.string(),
    mergeP90: z.string(),
    runTime: z.string(),
    minutes: z.string(),
    runMedian: z.string(),
    openPulls: z.string(),
    drift: z.string(),
    driftAt: z.string(),
    none: z.string(),
    noMerge: z.string(),
    noGreen: z.string(),
    noCheck: z.string(),
    checkFailed: z.string(),
    notRead: z.string(),
  }),
  /** The QA tab's label. */
  qa: z.string(),
  /** The QA tab (increment three, R2 to R4): its two groups, the empty list, each status and worktree. */
  qaGroups: z.record(QaPhase, z.string()),
  noQa: z.string(),
  qaStatuses: z.record(QaStatus, z.string()),
  qaWorktrees: z.record(QaWorktree, z.string()),
  /** A QA item's page (d-135): its back row to the QA tab, its two headings and the line with no comment. */
  qaItem: z.object({
    back: z.string(),
    backLabel: z.string(),
    steps: z.string(),
    noSteps: z.string(),
    review: z.string(),
    noComments: z.string(),
  }),
  /**
   * The Architecture tab (increment two, R9, R10, R14, R15): the chip row's name and the System chip, the line with
   * no diagram, the caption (`{view}`, `{commit}`, `{date}`) and each view's name, the line under a diagram wider
   * than its box (R16), Regenerate (R12), the Stack's heading and source, the Parts heading, and the line while a run goes.
   */
  arch: z.object({
    chips: z.string(),
    system: z.string(),
    none: z.string(),
    caption: z.string(),
    views: z.record(z.enum(['container', 'component', 'build']), z.string()),
    scrollHint: z.string(),
    regenerate: z.string(),
    stack: z.string(),
    stackSource: z.string(),
    /** The System scope's Parts panel heading (NCC-210). */
    parts: z.string(),
    running: z.string(),
    /** The line of the scope's last run when it failed (`{code}`, `{date}`); only a good run clears it. */
    failed: z.string(),
  }),
  /** The QA tables (R4 to R6; D06, T06b, T06, M06): the search, the chips, the heads, the row buttons and the ages. */
  qaTools: z.object({
    search: z.string(),
    chips: z.string(),
    noMatch: z.string(),
    heads: z.record(z.enum(['work', 'repository', 'status', 'worktree', 'comments', 'asked', 'action']), z.string()),
    launch: z.string(),
    stop: z.string(),
    open: z.string(),
    stopAll: z.string(),
    /** The line under Before merge that says why Launch, Stop and Stop all are off, with the issue that turns them on. */
    offLine: z.string(),
    /** The age of an ask after its number: "min ago", "h ago", "d ago". */
    ago: z.object({ minutes: z.string(), hours: z.string(), days: z.string() }),
  }),
})
export type ProjectPageWords = z.infer<typeof ProjectPageWords>

/**
 * A project page's tab (R4): Overview and Ideas of increment one, Repositories and Architecture of increment two
 * (d-133) and QA of increment three.
 */
export const ProjectTab = z.enum(['overview', 'repositories', 'architecture', 'qa', 'ideas'])
export type ProjectTab = z.infer<typeof ProjectTab>

/** An Inbox panel row (R5): the item's kind tile, title, project and age ("5d"). */
const InboxRow = z.object({
  /** On the live page: the Inbox item's ID, so a press opens it on the Inbox page. */
  id: z.string().optional(),
  kind: z.enum(['approval', 'question', 'review', 'action']),
  title: z.string(),
  meta: z.string(),
  age: z.string(),
})
/** An open PR of the Queue panel (R6): its title, `<repository>#<number>` and its pill. */
const PullRow = z.object({
  /** Queue item ID (16-hex hash) on the live Queue, for priority writes and Move to Linear. */
  id: z.string().optional(),
  title: z.string(),
  meta: z.string(),
  status: z.enum(['draft', 'ciFailed', 'ciRunning', 'inReview']),
  /** On the live page: its repository, number and page, for that repository's Open PRs panel (d-135). */
  repository: z.string().optional(),
  number: z.number().int().positive().optional(),
  url: z.string().optional(),
  /** On the live Queue (increment four): Linear priority 0–4, issue ID or local mark, and owner chat title. */
  priority: z.number().int().min(0).max(4).optional(),
  issue: z.string().optional(),
  local: z.boolean().optional(),
  owner: z.string().optional(),
})
/** An issue under an "Up next" Linear project (increment four, R10). */
export const QueueUpNextIssue = z.object({
  id: z.string(),
  issue: z.string(),
  title: z.string(),
  state: z.string(),
  priority: z.number().int().min(0).max(4),
})
export type QueueUpNextIssue = z.infer<typeof QueueUpNextIssue>
/** A Linear project under "Up next" (increment four, R9). */
export const QueueUpNextProject = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  priority: z.number().int().min(0).max(4),
  openIssues: z.number().int().nonnegative(),
  issues: z.array(QueueUpNextIssue),
})
export type QueueUpNextProject = z.infer<typeof QueueUpNextProject>
/**
 * A chat of the Chats panel (R7): a herdr chat tagged with the project, its workspace's label, its status and its
 * other tags as `<key>/<value>` ("area/bridge").
 */
const ChatRow = z.object({
  id: z.string(),
  title: z.string(),
  workspace: z.string(),
  status: ChatStatus,
  tags: z.array(z.string()).optional(),
  /** The agent, for the mark before the title; none in a fixture that draws none. */
  kind: z.enum(['claude', 'agy', 'codex']).optional(),
  /** The model as the app writes it ("Opus 5.5"); none when herdr gives none. */
  model: z.string().optional(),
  /** The context used, 0 to 100; none when herdr gives none. */
  context: z.number().min(0).max(100).optional(),
})

/**
 * One group of the Context drift panel (D01): a repository's `agents-md` findings, or the folder layout's. `meta` is
 * the kinds with their counts ("13 too long · 2 old links") or the line in place of them; `count` the findings.
 */
export const ContextDriftGroup = z.object({
  key: z.string(),
  title: z.string(),
  meta: z.string(),
  count: z.number().int().nonnegative(),
  /** Each finding's line, shown when the group is open. */
  findings: z.array(z.string()),
  /** The group's read runs: a loading row in its place. */
  loading: z.boolean().optional(),
})
export type ContextDriftGroup = z.infer<typeof ContextDriftGroup>

/** The Context drift panel (R9): when the check ran ("Checked 5m ago"), its findings or `empty`, and Run check. */
export const ProjectDrift = z.object({
  title: z.string(),
  checked: z.string().optional(),
  /** What the check reads, after `checked` on its line, such as "Folder layout and hooks." */
  scope: z.string().optional(),
  findings: z.array(z.string()),
  /** The line in place of findings, such as "No drift found" or "The check did not run". */
  empty: z.string().optional(),
  run: z.string(),
  running: z.string(),
  /** A check runs: Run check is off and says `running`. */
  busy: z.boolean().optional(),
  /** The line of a read or a run that missed, such as "Drift not read — the server answered 500". */
  notRead: z.string().optional(),
  /** The findings by repository, then the folder layout's (D01): the panel's rows. */
  groups: z.array(ContextDriftGroup).optional(),
})
export type ProjectDrift = z.infer<typeof ProjectDrift>

/** A project's Overview panels (R5, R6, R9); `unread` is the line of the repositories whose PRs were not read. */
export const ProjectOverview = z.object({
  /** `notRead` is the line of an Inbox read that missed, such as "Inbox not read — the server answered 500". */
  inbox: z.object({ needsYou: z.array(InboxRow), toReview: z.array(InboxRow), notRead: z.string().optional() }),
  queue: z.object({
    inProgress: z.array(PullRow),
    unread: z.string().optional(),
    /** On the live page: the repositories whose PRs were not read, for their Open PRs panels (d-135). */
    unreadRepositories: z.array(z.string()).optional(),
    /** On the live Queue (increment four): Linear projects under "Up next" and Linear read state. */
    upNext: z.array(QueueUpNextProject).optional(),
    linear: z.enum(['ok', 'noTeam', 'notRead']).optional(),
    notRead: z.string().optional(),
  }),
  /** The Context drift panel (D01, T01, T01b, M01). */
  drift: ProjectDrift.optional(),
  /** The Chats panel (R7), from the live page only; `notRead` is the line of a read that missed. */
  chats: z.object({ rows: z.array(ChatRow), notRead: z.string().optional() }).optional(),
})
export type ProjectOverview = z.infer<typeof ProjectOverview>

/** One idea of the Ideas tab (R10): its record's ID, title, summary, tags, kind, state and day ("Today", "23 Nov"). */
export const IdeaRow = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  summary: z.string(),
  tags: z.array(z.string()),
  kind: z.enum(['idea', 'proposal', 'audit']),
  state: z.enum(['open', 'in-design', 'needs-you', 'decided', 'parked']),
  updated: z.string(),
})
export type IdeaRow = z.infer<typeof IdeaRow>

/** The Ideas tab's rows, newest first, or none and the line of a read that missed. */
export const ProjectIdeas = z.object({ rows: z.array(IdeaRow), notRead: z.string().optional() })
export type ProjectIdeas = z.infer<typeof ProjectIdeas>

/** An open PR of a repository card's Open PRs panel (d-135): its title, number, pill and, live, its page. */
const RepositoryPull = z.object({
  title: z.string(),
  number: z.number().int().positive(),
  status: z.enum(['draft', 'ciFailed', 'ciRunning', 'inReview']),
  url: z.string().optional(),
})

/** A CI job's bar (R6): its name and its median minutes in the newest green runs. */
const RepositoryJob = z.object({ name: z.string().min(1), minutes: z.number().nonnegative() })

/**
 * A repository card's CI jobs panel (R6, d-135): the slowest jobs, the slowest first; `more` jobs not drawn, each at
 * most `moreMinutes`; and the green runs (`runs`) the medians come from.
 */
export const RepositoryJobs = z.object({
  rows: z.array(RepositoryJob),
  more: z.number().int().nonnegative(),
  moreMinutes: z.number().nonnegative().nullable(),
  runs: z.number().int().nonnegative(),
})
export type RepositoryJobs = z.infer<typeof RepositoryJobs>

/** One finding group of a repository's Context drift panel (R7): its rule's title, its paths and its findings. */
const DriftGroup = z.object({ title: z.string(), paths: z.array(z.string()), count: z.number().int().positive() })

/**
 * A repository card's Context drift panel (R7, d-135): the line of the last check (when, and the snapshot's commit),
 * its findings by rule and their `total` (none when no check ran or the read missed), `listed` when the server
 * keeps fewer than `total`, `empty` in place of the groups, `busy` while Run check goes, and `notRead` for a read
 * or a run that missed.
 */
export const RepositoryDriftCheck = z.object({
  line: z.string().optional(),
  groups: z.array(DriftGroup),
  total: z.number().int().nonnegative().optional(),
  listed: z.string().optional(),
  empty: z.string().optional(),
  busy: z.boolean().optional(),
  notRead: z.string().optional(),
})
export type RepositoryDriftCheck = z.infer<typeof RepositoryDriftCheck>

/**
 * One repository of the Repositories tab (increment two, R2, R8; its card, d-135), as the server gives it: each count
 * or fact null when not read or off GitHub, and `unread` naming the parts not read.
 */
export const RepositoryRow = z.object({
  id: z.string().min(1),
  role: z.string(),
  /** Its GitHub repository, for View on GitHub; null off GitHub. */
  github: z.object({ owner: z.string().min(1), name: z.string().min(1) }).nullable(),
  visibility: z.enum(['public', 'private', 'internal']).nullable(),
  /** Its newest release tag, such as "v1.0.0-beta.133"; null with none or not read. */
  release: z.string().nullable(),
  openPulls: z.number().int().nonnegative().nullable(),
  worktrees: z.number().int().nonnegative().nullable(),
  unread: z.array(z.enum(['about', 'pulls', 'worktrees'])),
  /**
   * Its CI numbers (R4), on the live page only: null when not read, `runs` null while the first read runs, `merge`
   * the merged PRs' median and p90 hours (each null with no PR merged), and `asOf` the read's age ("3h") when it is
   * older than 10 minutes, else null.
   */
  ci: z
    .object({
      runs: z.object({ green: z.number().int().nonnegative(), finished: z.number().int().nonnegative() }).nullable(),
      runMinutes: z.number().nonnegative().nullable(),
      merge: z
        .object({ medianHours: z.number().nonnegative().nullable(), p90Hours: z.number().nonnegative().nullable() })
        .nullable(),
      asOf: z.string().nullable(),
    })
    .nullable()
    .optional(),
  /**
   * Its last drift check (R7), on the live page only: its findings, `unchecked` before the first check, `failed`
   * when the check did not run, and null when the read missed.
   */
  drift: z
    .union([z.number().int().nonnegative(), z.enum(['unchecked', 'failed'])])
    .nullable()
    .optional(),
  /** Its Open PRs panel (d-135): the open PRs, or `notRead` when they were not read. */
  pulls: z.object({ rows: z.array(RepositoryPull), notRead: z.boolean().optional() }).optional(),
  /** Its CI jobs panel (R6): the jobs, `reading` while the first CI read runs, or null when not read. */
  jobs: z
    .union([RepositoryJobs, z.literal('reading')])
    .nullable()
    .optional(),
  /** Its Context drift panel (R7). */
  driftCheck: RepositoryDriftCheck.optional(),
})
export type RepositoryRow = z.infer<typeof RepositoryRow>

/** The Repositories tab's rows in `project.yaml` order, or none and the line of a read that missed. */
export const ProjectRepositories = z.object({ rows: z.array(RepositoryRow), notRead: z.string().optional() })
export type ProjectRepositories = z.infer<typeof ProjectRepositories>

/** The QA tab's items, newest ask first, or none and the line of a read that missed. */
export const ProjectQa = z.object({
  rows: z.array(QaItem),
  notRead: z.string().optional(),
  /** The time of the read, from which each row's age counts; with none a row shows no age. */
  readAt: z.iso.datetime().optional(),
})
export type ProjectQa = z.infer<typeof ProjectQa>

/** A scope chip of the Architecture tab (R9): the contract's scope (`@system` or a repository ID) and its label. */
const ArchitectureChip = z.object({ value: z.string().min(1), label: z.string().min(1) })

/**
 * The Architecture tab (increment two, R9, R10): the scope chips, the shown scope with its title, its caption (null
 * with no diagram) and its kept model, whether a run goes, or the line of a read that missed.
 */
export const ProjectArchitecture = z.object({
  chips: z.array(ArchitectureChip),
  scope: z.string().min(1),
  title: z.string(),
  caption: z.string().nullable(),
  running: z.boolean(),
  model: ArchitectureModel.nullable(),
  notRead: z.string().optional(),
  /** The line of a Regenerate that missed, such as "Not regenerated — the server answered 409". */
  notRegenerated: z.string().optional(),
  /** The line of the scope's last run when it failed, such as "Last run failed — not-built, 2026-11-28". */
  failed: z.string().optional(),
})
export type ProjectArchitecture = z.infer<typeof ProjectArchitecture>

/** An idea's page (R11): its row and its record's text as Markdown. */
export const IdeaPage = z.object({
  row: IdeaRow,
  body: z.string(),
  /** The record's file in the project's brain folder (`ideas/<name>.md`), or null when the server gives none. */
  file: z.string().nullable(),
  /** The items of the record's "## Open questions" list, which `body` then leaves out (ideaBody.ts); none when it has none. */
  questions: z.array(z.string()).optional(),
  /** Where it came from; none when not known. */
  source: IdeaSource.optional(),
  /** The brain records that its text links to (D09's Links panel); none when not known. */
  links: z.array(IdeaLink).optional(),
})
export type IdeaPage = z.infer<typeof IdeaPage>

export const ProjectsData = z.object({
  title: z.string(),
  /** New project: drawn as the frames do; it opens New project's form (increment four, d-133). */
  newProject: z.string(),
  /** The Inbox needs-you count on the rail and the tab bar. */
  railBadge: z.number().int().nonnegative(),
  /** The cards' heading for a screen reader, between the page's h1 and each card's h3; no frame draws it. */
  cardsHeading: z.string(),
  menu: ProjectMenuWords,
  page: ProjectPageWords,
  /** The cards in the order they show: the pinned ones first. */
  projects: z.array(ProjectCard),
  /** Set when the cards came from the server (liveProjects.ts), so the entry sends a pin to it. */
  live: z.object({}).optional(),
  /** The open project's Overview panels; with none the Overview tab draws none (the home, the live page for now). */
  overview: ProjectOverview.optional(),
  /** The open project's Ideas tab (R10), read when the tab shows; with none the tab draws nothing. */
  ideas: ProjectIdeas.optional(),
  /** The open project's Repositories tab (increment two), read when the tab shows; with none the tab draws nothing. */
  repositories: ProjectRepositories.optional(),
  /** The open project's QA tab (increment three), read when the tab shows; with none the tab draws nothing. */
  qa: ProjectQa.optional(),
  /** The open project's Architecture tab (increment two), read when the tab shows; with none the tab draws nothing. */
  architecture: ProjectArchitecture.optional(),
  /** The idea whose page shows in place of the tabs (R11). */
  idea: IdeaPage.optional(),
  /** The QA item whose page shows in place of the tabs (d-135), as the server gives it. */
  qaItem: QaItemDetailResponse.optional(),
  /** The line of a read or a pin that missed, such as "Projects not read — the server answered 500". */
  notice: z.string().optional(),
})
export type ProjectsData = z.infer<typeof ProjectsData>

/** Quick chat's composer (R8): open while set, off while busy, and the line of a start kept back. */
export const QuickChatStatus = z.object({
  busy: z.boolean().optional(),
  line: z.string().optional(),
  retry: z.boolean().optional(),
})
export type QuickChatStatus = z.infer<typeof QuickChatStatus>

/** The view state a frame shows. */
export const ProjectsUi = z.object({
  /** The slug of the card whose ⋯ menu is open (D10: Pinpoint). */
  menuFor: z.string().optional(),
  /** The More drawer, which a tablet's or phone's More opens. */
  moreOpen: z.boolean().optional(),
  /** The slug of the project whose page shows (`/projects/<slug>`, R4); the home shows when not set. */
  open: z.string().optional(),
  /** The project page's selected tab; Overview when not set. */
  tab: ProjectTab.optional(),
  /** The Architecture tab's scope (`?scope=`, R9): `@system` or a repository ID; the first scope when not set. */
  scope: z.string().optional(),
  quickChat: QuickChatStatus.optional(),
  /** "Chat about this idea" on an idea's page (NCC-132 AC2): busy, or the line of a start or send that missed. */
  ideaChat: QuickChatStatus.optional(),
  /** Park or Reopen on an idea's page (R17): busy, or the line of a write that missed. */
  ideaPark: QuickChatStatus.optional(),
  /** Make a feature on an idea's page (R15, R16): busy, or the line of a write that missed. */
  ideaFeature: QuickChatStatus.optional(),
  /** The ID of the idea whose page shows (`?idea=`, R11). */
  idea: z.string().optional(),
  /** The issue key of the QA item whose page shows (`?qa=`, d-135). */
  qa: z.string().optional(),
  /** The Ideas tab's search, sort and page; the defaults when not set. */
  ideasView: IdeasView.optional(),
  /** The Overview's groups the owner opened or closed; "Needs you", "In progress" and "Up next" start open. */
  groupsOpen: z.partialRecord(z.enum(['needsYou', 'toReview', 'inProgress', 'upNext']), z.boolean()).optional(),
})
export type ProjectsUi = z.infer<typeof ProjectsUi>

/** The schema of one Projects state, for the state checks. */
export const ProjectsState = z.object({ data: ProjectsData, ui: ProjectsUi })
