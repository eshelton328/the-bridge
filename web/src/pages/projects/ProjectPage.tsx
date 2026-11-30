// A project's page (`/projects/<slug>`, R4): the connected entry of the
// project route, which reads the router and stores as ProjectsPage does for
// the home. It keeps what the owner changes (the tab, the More drawer) for the
// shown `?state=`, and Back to Projects opens the home. Quick chat works on the
// live project only (liveQuickChat.ts): each send is a new start, Retry the last.
// The Inbox panel loads again on each `inbox.changed` burst (no timer, NCC-138),
// and the Chats panel too while the Overview tab is open (NCC-130).
// The tab, the open idea and the open QA item are in the address (`?tab=ideas`,
// `?idea=`, `?tab=qa&qa=`), so a reload and the browser's Back keep them (R10, R11, d-135). A repository card's
// Architecture opens `?tab=architecture&scope=<repository>` (d-135).
// Run check (R9), and a repository card's (R7), keeps its busy state and its answer here, as the server keeps no
// busy state, by project and repository, so a loader read during a check keeps both.
import type { ChatStatus, QaAnswer, QaDraftRequest } from '@bridge/contract'
import { getRouteApi, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import {
  useInboxBadge,
  useInboxChanges,
  useChatStatus,
  useArchitectureChanges,
  useProjectsChanges,
  useQaChanges,
  useQueueChanges,
  useWorkspacesChanges,
} from '../../lib/inboxFeed.ts'
import { navRoute } from '../../lib/navRoutes.ts'
import { MarkdownFeaturesContext } from '../../blocks/markdownFeatures.ts'
import { useSettingsRichText, useVisibleNavPages } from '../../state/settingsStore.ts'
import type { DriftRunMiss, ProjectChats, ProjectInbox } from './liveProjects.ts'
import { ideaPrompt } from './ideaChat.ts'
import type { QuickChatAttempt } from './liveQuickChat.ts'
import { ProjectsScreen } from './screens/ProjectsScreen.tsx'
import type {
  IdeaPage,
  ProjectDrift,
  ProjectOverview,
  ProjectsUi,
  RepositoryDriftCheck,
  RepositoryRow,
} from './types.ts'
import { useRepositoryDrift } from './useRepositoryDrift.ts'

const route = getRouteApi('/projects_/$slug')

type Changed = { of: string | undefined; ui: Partial<ProjectsUi> }

type RepoDrift = Pick<RepositoryRow, 'drift' | 'driftCheck'>

/** A Run check: busy until its answer, then its run or its miss (a line), for the state `of` shown when it came. */
type Ran<T, S, M = string> = 'busy' | ({ of: S } & ({ ok: true; value: T } | { ok: false; miss: M }))

/** `shown` while `run` goes, from any loader read; then with its answer while `state` is the one it came to. */
function withRun<V, T, S, M>(
  shown: V | undefined,
  run: Ran<T, S, M> | undefined,
  state: S,
  change: { busy: (shown: V) => V; answered: (shown: V, run: Exclude<Ran<T, S, M>, 'busy'>) => V },
): V | undefined {
  if (shown === undefined || run === undefined) return shown
  if (run === 'busy') return change.busy(shown)
  return run.of === state ? change.answered(shown, run) : shown
}

export function ProjectPage() {
  const state = route.useLoaderData()
  const navPages = useVisibleNavPages()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const [changed, setChanged] = useState<Changed>({ of: search.state, ui: {} })
  const ui = {
    ...state.ui,
    ...(changed.of === search.state ? changed.ui : {}),
    // A QA item shows on the QA tab whatever `?tab=` says, as the loader reads it there.
    tab: search.qa !== undefined ? 'qa' : (search.tab ?? state.ui.tab),
    scope: search.scope ?? state.ui.scope,
  }
  // The search with `tab`, `idea`, `scope` and `qa` as given; a key with no value is left out, so the address has none.
  const view = (tab: ProjectsUi['tab'], idea?: string, scope?: string, qa?: string) => ({
    ...(search.state === undefined ? {} : { state: search.state }),
    ...(search.source === undefined ? {} : { source: search.source }),
    ...(tab === undefined || tab === 'overview' ? {} : { tab }),
    ...(idea === undefined ? {} : { idea }),
    ...(scope === undefined ? {} : { scope }),
    ...(qa === undefined ? {} : { qa }),
  })
  const live = state.data.live !== undefined
  // The owner's rich text settings, for an idea's page (Settings → Rich text).
  const richText = useSettingsRichText()
  const railBadge = useInboxBadge(state.data.railBadge, live)
  // The Inbox panel's latest read after a change, for the loaded state it replaces.
  const [inbox, setInbox] = useState<{ of: typeof state; read: ProjectInbox } | undefined>(undefined)
  const readingRef = useRef<AbortController | undefined>(undefined)
  const shown = inbox?.of === state ? inbox.read : undefined
  // The server's PR answer changed after a run behind a read (NCC-156): the loader reads the project again.
  const router = useRouter()
  useProjectsChanges(live && state.ui.open !== undefined, () => void router.invalidate())
  // A diagram run ended (R12): the loader reads the scopes and the shown diagram again.
  useArchitectureChanges(
    live && state.ui.open !== undefined && state.ui.tab === 'architecture',
    () => void router.invalidate(),
  )
  // A Queue priority write or Move to Linear happened (increment four): the loader reads the project again.
  useQueueChanges(live && state.ui.open !== undefined, () => void router.invalidate())
  // A QA launch, stop, draft or review changed (increment three): reload while on the QA tab.
  useQaChanges(live && state.ui.open !== undefined && ui.tab === 'qa', () => void router.invalidate())
  // The Chats panel's latest read after a change. One read at a time; a change during it gives one more after it.
  const [chats, setChats] = useState<{ of: typeof state; read: ProjectChats } | undefined>(undefined)
  // `seen`: each chat.status that came during the running read, newer than that read's answer may be.
  const chatsRef = useRef({ busy: false, again: false, gone: false, seen: new Map<string, ChatStatus>() })
  // The latest render's read, so a tab change counts at once: only while the Overview tab is open.
  const readChatsRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    readChatsRef.current = () => {
      const [slug, flight] = [state.ui.open, chatsRef.current]
      if (slug === undefined || (ui.tab ?? 'overview') !== 'overview' || flight.gone) return
      if (flight.busy) return void (flight.again = true)
      flight.busy = true
      flight.seen = new Map()
      void import('./liveProjects.ts')
        .then((m) => m.readProjectChats(slug))
        .then((read) => {
          // A read that missed keeps the rows shown, as the Inbox's does.
          if (read.notRead === undefined && !flight.gone) {
            const rows = read.rows.map((c) => ({ ...c, status: flight.seen.get(c.id) ?? c.status }))
            setChats({ of: state, read: { ...read, rows } })
          }
        })
        .finally(() => {
          const again = flight.again
          flight.busy = flight.again = false
          if (again) readChatsRef.current()
        })
    }
  })
  // StrictMode runs this cleanup once on mount, so the mount sets the flag back.
  useEffect(() => {
    const flight = chatsRef.current
    flight.gone = false
    return () => {
      flight.gone = true
    }
  }, [])
  useInboxChanges(
    live && state.ui.open !== undefined,
    () => {
      const slug = state.ui.open
      if (slug === undefined) return
      readingRef.current?.abort()
      const reading = (readingRef.current = new AbortController())
      void import('./liveProjects.ts')
        .then((m) => m.readProjectInbox(slug, reading.signal))
        .then((read) => {
          // A read after a change that missed keeps the rows shown; the loader's miss shows its line.
          if (read.count !== undefined && !reading.signal.aborted) setInbox({ of: state, read })
        })
        .catch((thrown: unknown) => {
          // A read that a leave or a later change stopped throws its abort.
          if (!reading.signal.aborted) throw thrown
        })
    },
    shown?.count ?? railBadge,
  )
  // The chats read again on each stream open and workspaces.changed; a chat.status changes one pill (NCC-149).
  useWorkspacesChanges(live && state.ui.open !== undefined, () => {
    readChatsRef.current()
  })
  useChatStatus(live && state.ui.open !== undefined, ({ chat, status }) => {
    if (chatsRef.current.busy) chatsRef.current.seen.set(chat, status)
    setChats((before) => {
      const rows = before?.of === state ? before.read : state.data.overview?.chats
      if (!rows?.rows.some((c) => c.id === chat && c.status !== status)) return before
      return { of: state, read: { ...rows, rows: rows.rows.map((c) => (c.id === chat ? { ...c, status } : c)) } }
    })
  })
  useEffect(() => () => readingRef.current?.abort(), [])
  const shownChats = chats?.of === state ? chats.read : undefined
  // Optimistic / written Queue override (R12) + error notice, scoped to the current loaded state.
  const [queueState, setQueueState] = useState<
    { of: typeof state; queue?: ProjectOverview['queue']; notice?: string } | undefined
  >(undefined)
  const shownQueue = queueState?.of === state ? queueState.queue : undefined
  const queueNotice = queueState?.of === state ? queueState.notice : undefined
  const loaded = state.data.overview
  const overview =
    loaded === undefined
      ? undefined
      : {
          ...loaded,
          inbox: shown?.inbox ?? loaded.inbox,
          queue: shownQueue ?? loaded.queue,
          chats: shownChats ?? loaded.chats,
        }
  // Each Run check by `<slug>` (the project's) or `<slug>/<repo>`: busy until its answer, then the answer for the
  // state shown when it came. A loader read (on projects.changed) replaces `state` but keeps both; the next read
  // after the answer gives the server's kept check, the answer's own run.
  const latestRef = useRef(state)
  useEffect(() => {
    latestRef.current = state
  })
  const [driftRuns, setDriftRuns] = useState<Record<string, Ran<ProjectDrift, typeof state, DriftRunMiss>>>({})
  const [repoRuns, setRepoRuns] = useState<Record<string, Ran<RepoDrift, typeof state>>>({})
  // Each repository group that loads is read (useRepositoryDrift); a Run check's answer has each repository's run.
  const readDrift = useRepositoryDrift(state.ui.open, state.data.overview?.drift)
  const shownDrift = withRun(readDrift, driftRuns[state.ui.open ?? ''], state, {
    busy: (d) => ({ ...d, busy: true, notRead: undefined }),
    // A layout miss keeps its last check, with each repository's run in its group.
    answered: (d, run) =>
      run.ok
        ? run.value
        : {
            ...d,
            busy: false,
            notRead: run.miss.line,
            groups: d.groups?.map((g) => run.miss.groups.find((r) => r.key === g.key) ?? g),
          },
  })
  const runDrift = async () => {
    const slug = state.ui.open
    if (slug === undefined || shownDrift === undefined || shownDrift.busy === true) return
    setDriftRuns((r) => ({ ...r, [slug]: 'busy' }))
    const groups = shownDrift.groups ?? []
    const result = await import('./liveProjects.ts').then((live) => live.runDrift(slug, groups))
    const answer: Ran<ProjectDrift, typeof state, DriftRunMiss> = result.ok
      ? { of: latestRef.current, ok: true, value: result.value }
      : { of: latestRef.current, ok: false, miss: result.error }
    setDriftRuns((r) => ({ ...r, [slug]: answer }))
  }
  // Each repository's Drift findings tile and Context drift panel, with its Run check.
  const loadedRepos = state.data.repositories
  const check = (row: RepositoryRow, change: Partial<RepositoryDriftCheck>) =>
    row.driftCheck === undefined ? row : { ...row, driftCheck: { ...row.driftCheck, ...change } }
  const repositories = loadedRepos && {
    ...loadedRepos,
    rows: loadedRepos.rows.map(
      (r) =>
        withRun(r, repoRuns[`${state.ui.open ?? ''}/${r.id}`], state, {
          busy: (row) => check(row, { busy: true, notRead: undefined }),
          answered: (row, run) => (run.ok ? { ...row, ...run.value } : check(row, { busy: false, notRead: run.miss })),
        }) ?? r,
    ),
  }
  const runRepositoryDrift = async (repo: string) => {
    const [slug, row] = [state.ui.open, repositories?.rows.find((r) => r.id === repo)]
    const before = row?.driftCheck
    if (slug === undefined || row === undefined || before === undefined || before.busy === true) return
    const key = `${slug}/${repo}`
    setRepoRuns((r) => ({ ...r, [key]: 'busy' }))
    const result = await import('./liveProjects.ts').then((live) => live.runRepositoryDrift(slug, repo))
    const answer: Ran<RepoDrift, typeof state> = result.ok
      ? { of: latestRef.current, ok: true, value: result.value }
      : { of: latestRef.current, ok: false, miss: result.error }
    setRepoRuns((r) => ({ ...r, [key]: answer }))
  }
  // The Architecture tab after a Regenerate, for the loaded state it replaces: running until the loader reads the
  // server's running state, or the line of a miss.
  const [regen, setRegen] = useState<{ of: typeof state; running: boolean; line?: string } | undefined>(undefined)
  const loadedArch = state.data.architecture
  const shownArch =
    loadedArch === undefined || regen?.of !== state
      ? loadedArch
      : { ...loadedArch, running: regen.running || loadedArch.running, notRegenerated: regen.line }
  const regenerate = async () => {
    const slug = state.ui.open
    if (slug === undefined || shownArch === undefined || shownArch.running) return
    const of = state
    setRegen({ of, running: true })
    const result = await import('./liveProjects.ts').then((live) => live.regenerateArchitecture(slug, shownArch.scope))
    if (result.ok) void router.invalidate()
    else setRegen({ of, running: false, line: result.error })
  }
  const changeUi = (change: Partial<ProjectsUi>) => {
    setChanged((c) => ({ of: search.state, ui: { ...(c.of === search.state ? c.ui : {}), ...change } }))
  }
  const attemptRef = useRef<QuickChatAttempt | undefined>(undefined)
  // Each run, a close and the unmount count up, so a late answer of an older run changes nothing.
  const runRef = useRef(0)
  useEffect(() => () => void (runRef.current += 1), [])
  // `status` is where the run shows: the Quick chat dialog, or the idea page's line (NCC-132 AC2).
  const run = async (next: QuickChatAttempt, status: 'quickChat' | 'ideaChat' = 'quickChat'): Promise<boolean> => {
    attemptRef.current = next
    const ran = (runRef.current += 1)
    // The address at the start: after a move (browser Back or Forward too) the answer opens no chat.
    const from = router.latestLocation.href
    changeUi({ [status]: { busy: true } })
    const result = await import('./liveQuickChat.ts').then((live) => live.quickChat(next))
    if (ran !== runRef.current) return false
    if (router.latestLocation.href !== from) {
      changeUi({ [status]: undefined })
      return false
    }
    if ('chat' in result) void navigate({ to: '/workspaces', search: { chat: result.chat } })
    else changeUi({ [status]: { line: result.line, retry: result.retry } })
    return 'chat' in result
  }
  const slug = state.ui.open
  const openIdea = state.data.idea
  // A retry of the idea's chat keeps its create ID and send ID, as Quick chat's Retry does.
  const chatAboutIdea = (project: string, idea: IdeaPage) => {
    const text = ideaPrompt(project, idea)
    const last = attemptRef.current
    const again = ui.ideaChat?.retry === true && last?.text === text
    void run(again ? last : { project, text, createId: crypto.randomUUID(), sendId: crypto.randomUUID() }, 'ideaChat')
  }
  // Park or Reopen (R17): busy until the answer, then the loader reads the idea again, or the line of a miss. A move
  // away counts up, so a late answer changes nothing.
  const parkRef = useRef(0)
  const parkIdea = async (project: string, idea: IdeaPage) => {
    const ran = (parkRef.current += 1)
    changeUi({ ideaPark: { busy: true } })
    const next = idea.row.state === 'parked' ? 'open' : 'parked'
    const result = await import('./liveProjects.ts').then((live) => live.setIdeaState(project, idea.row.id, next))
    if (ran !== parkRef.current) return
    changeUi({ ideaPark: result.ok ? undefined : { line: result.error } })
    if (result.ok) void router.invalidate()
  }
  // Make a feature (R15, R16): busy until the answer, then reload the idea (now In design with feature link).
  const featureRef = useRef(0)
  const makeFeature = async (project: string, idea: IdeaPage) => {
    const ran = (featureRef.current += 1)
    changeUi({ ideaFeature: { busy: true } })
    const result = await import('./liveProjects.ts').then((live) => live.makeIdeaFeature(project, idea.row.id))
    if (ran !== featureRef.current) return
    changeUi({ ideaFeature: result.ok ? undefined : { line: result.error } })
    if (result.ok) void router.invalidate()
  }
  // Queue priority write (R12): optimistic update, then replace with server order or revert with fault line.
  const changeQueuePriority = async (item: string, priority: number) => {
    if (slug === undefined || overview === undefined) return
    const of = state
    const prev = overview.queue
    const optimistic: ProjectOverview['queue'] = {
      ...prev,
      inProgress: prev.inProgress.map((p) => (p.id === item ? { ...p, priority } : p)),
      ...(prev.upNext === undefined
        ? {}
        : {
            upNext: prev.upNext.map((proj) => ({
              ...proj,
              priority: proj.id === item ? priority : proj.priority,
              issues: proj.issues.map((i) => (i.id === item ? { ...i, priority } : i)),
            })),
          }),
    }
    setQueueState({ of, queue: optimistic })
    const result = await import('./liveProjects.ts').then((live) => live.setQueuePriority(slug, item, priority))
    if (result.ok) {
      setQueueState({ of, queue: result.value })
      void router.invalidate()
    } else {
      setQueueState({ of, queue: prev, notice: result.error })
    }
  }
  // Queue Move to Linear (R13): files Triage issue and refreshes Queue.
  const moveQueueToLinear = async (item: string) => {
    if (slug === undefined || overview === undefined) return
    const of = state
    setQueueState({ of, queue: overview.queue })
    const result = await import('./liveProjects.ts').then((live) => live.moveQueueItemToLinear(slug, item))
    if (result.ok) {
      setQueueState(undefined)
      void router.invalidate()
    } else {
      setQueueState({ of, queue: overview.queue, notice: result.error })
    }
  }
  // QA actions (increment three, R7–R14): Launch, Stop, Stop all, Drafts, Submit review.
  const [qaBusyIssues, setQaBusyIssues] = useState<ReadonlySet<string>>(() => new Set())
  const [qaStopAllBusy, setQaStopAllBusy] = useState(false)
  const [qaNotice, setQaNotice] = useState<string | undefined>(undefined)
  const setQaBusy = (issue: string, busy: boolean) => {
    setQaBusyIssues((current) => {
      const next = new Set(current)
      if (busy) next.add(issue)
      else next.delete(issue)
      return next
    })
  }
  const launchQa = async (issue: string) => {
    if (slug === undefined) return
    setQaNotice(undefined)
    setQaBusy(issue, true)
    const result = await import('./liveProjects.ts').then((m) => m.launchQaItem(slug, issue))
    setQaBusy(issue, false)
    if (result.ok) void router.invalidate()
    else setQaNotice(result.error)
  }
  const stopQa = async (issue: string) => {
    if (slug === undefined) return
    setQaNotice(undefined)
    setQaBusy(issue, true)
    const result = await import('./liveProjects.ts').then((m) => m.stopQaItem(slug, issue))
    setQaBusy(issue, false)
    if (result.ok) void router.invalidate()
    else setQaNotice(result.error)
  }
  const stopAllQa = async () => {
    if (slug === undefined) return
    setQaNotice(undefined)
    setQaStopAllBusy(true)
    const result = await import('./liveProjects.ts').then((m) => m.stopAllQaItems(slug))
    setQaStopAllBusy(false)
    if (result.ok) void router.invalidate()
    else setQaNotice(result.error)
  }
  const saveQaDraft = async (issue: string, draftId: string, draft: QaDraftRequest): Promise<boolean> => {
    if (slug === undefined) return false
    setQaNotice(undefined)
    const result = await import('./liveProjects.ts').then((m) => m.saveQaDraft(slug, issue, draftId, draft))
    if (result.ok) {
      void router.invalidate()
      return true
    }
    setQaNotice(result.error)
    return false
  }
  const deleteQaDraft = async (issue: string, draftId: string): Promise<boolean> => {
    if (slug === undefined) return false
    setQaNotice(undefined)
    const result = await import('./liveProjects.ts').then((m) => m.deleteQaDraft(slug, issue, draftId))
    if (result.ok) {
      void router.invalidate()
      return true
    }
    setQaNotice(result.error)
    return false
  }
  const submitQaReview = async (issue: string, answer: QaAnswer): Promise<boolean> => {
    if (slug === undefined) return false
    setQaNotice(undefined)
    const result = await import('./liveProjects.ts').then((m) => m.submitQaReview(slug, issue, answer))
    if (result.ok) {
      const { posted, prompted } = result.value
      const comments = posted === 1 ? '1 draft comment' : `${String(posted)} draft comments`
      setQaNotice(
        `Review submitted — posted ${comments} and your answer${prompted ? ' and notified the owner chat' : ''}.`,
      )
      void router.invalidate()
      return true
    }
    setQaNotice(result.error)
    return false
  }
  const screen = (
    <ProjectsScreen
      settingsEntry
      navPages={navPages}
      data={{
        ...state.data,
        railBadge,
        overview: overview && { ...overview, drift: shownDrift },
        ...(repositories && { repositories }),
        architecture: shownArch,
      }}
      ui={ui}
      viewport="desktop"
      onNavigate={(page) => {
        const to = navRoute(page)
        if (to !== undefined) void navigate({ to })
      }}
      onUiChange={(change) => {
        if ('quickChat' in change && change.quickChat === undefined) runRef.current += 1
        if (change.tab !== undefined) void navigate({ search: view(change.tab) })
        else if (change.scope !== undefined) void navigate({ search: view(ui.tab, undefined, change.scope) })
        else changeUi(change)
      }}
      onBack={() => void navigate({ to: '/projects', search: { source: search.source } })}
      onQuickChatSend={
        state.data.live === undefined || slug === undefined
          ? undefined
          : (text) => run({ project: slug, text, createId: crypto.randomUUID(), sendId: crypto.randomUUID() })
      }
      onRunDrift={state.data.live === undefined ? undefined : () => void runDrift()}
      onRunRepositoryDrift={state.data.live === undefined ? undefined : (repo) => void runRepositoryDrift(repo)}
      onRegenerate={state.data.live === undefined ? undefined : () => void regenerate()}
      onChatOpen={(chat) => void navigate({ to: '/workspaces', search: { chat } })}
      onInboxOpen={(item) => void navigate({ to: '/inbox', search: { item } })}
      onLinkOpen={(url) => {
        window.open(url, '_blank', 'noopener,noreferrer')
      }}
      onIdeaOpen={(idea) => {
        parkRef.current += 1
        featureRef.current += 1
        changeUi({ ideaChat: undefined, ideaPark: undefined, ideaFeature: undefined })
        void navigate({ search: view('ideas', idea) })
      }}
      onIdeaBack={() => {
        runRef.current += 1
        parkRef.current += 1
        featureRef.current += 1
        changeUi({ ideaChat: undefined, ideaPark: undefined, ideaFeature: undefined })
        void navigate({ search: view('ideas') })
      }}
      onIdeaChat={
        state.data.live === undefined || slug === undefined || openIdea === undefined
          ? undefined
          : () => {
              chatAboutIdea(slug, openIdea)
            }
      }
      onArchitecture={(repo) => void navigate({ search: view('architecture', undefined, repo) })}
      onQaBack={() => {
        setQaNotice(undefined)
        void navigate({ search: view('qa') })
      }}
      onQaOpen={(issue) => {
        setQaNotice(undefined)
        void navigate({ search: view('qa', undefined, undefined, issue) })
      }}
      onQaLaunch={
        state.data.live === undefined || slug === undefined
          ? undefined
          : (issue) => {
              void launchQa(issue)
            }
      }
      onQaStop={
        state.data.live === undefined || slug === undefined
          ? undefined
          : (issue) => {
              void stopQa(issue)
            }
      }
      onQaStopAll={
        state.data.live === undefined || slug === undefined
          ? undefined
          : () => {
              void stopAllQa()
            }
      }
      qaBusyIssues={qaBusyIssues}
      qaStopAllBusy={qaStopAllBusy}
      qaNotice={qaNotice}
      onQaSaveDraft={state.data.live === undefined || slug === undefined ? undefined : saveQaDraft}
      onQaDeleteDraft={state.data.live === undefined || slug === undefined ? undefined : deleteQaDraft}
      onQaSubmitReview={state.data.live === undefined || slug === undefined ? undefined : submitQaReview}
      onIdeaPark={
        state.data.live === undefined || slug === undefined || openIdea === undefined
          ? undefined
          : () => {
              void parkIdea(slug, openIdea)
            }
      }
      onIdeaMakeFeature={
        state.data.live === undefined || slug === undefined || openIdea === undefined
          ? undefined
          : () => {
              void makeFeature(slug, openIdea)
            }
      }
      onQueuePriority={
        state.data.live === undefined || slug === undefined
          ? undefined
          : (item, priority) => {
              void changeQueuePriority(item, priority)
            }
      }
      onQueueMoveToLinear={
        state.data.live === undefined || slug === undefined
          ? undefined
          : (item) => {
              void moveQueueToLinear(item)
            }
      }
      queueNotice={queueNotice}
      onQuickChatRetry={() => {
        if (attemptRef.current !== undefined) void run(attemptRef.current)
      }}
    />
  )
  return <MarkdownFeaturesContext value={richText}>{screen}</MarkdownFeaturesContext>
}
