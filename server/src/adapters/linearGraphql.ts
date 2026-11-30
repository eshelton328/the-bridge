// The Linear port's real adapter (f-008 increment three): one GraphQL read of
// a team's issues with the QA labels, in pages, through fetch. The key is a
// 0600 file that `BRIDGE_LINEAR_KEY_FILE` names, read at each request and
// sent only in the Authorization header; it never goes into a result, a
// fault or a log. Text is cut to the contract's limits before the schema
// reads it. A fault is its reason and a code only.
import { lstat, readFile } from 'node:fs/promises'
import { maxProjectTitle, maxQaText, QaIssueId } from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import { z } from 'zod'
import type { IssuePriority, LinearFault, LinearIssue, LinearIssues, LinearProject } from '../services/qa.ts'

const endpoint = 'https://api.linear.app/graphql'
/**
 * The most pages of 25 QA issues one read follows, so a read still covers 250 issues; more is the fault `too-many`.
 * Linear refuses a query over 10,000 complexity points, and a connection multiplies its children by its size: 25
 * issues with their 50 labels and 100 comments score 7,715, where 50 scored 15,430 (NCC-225).
 */
const maxPages = 10

const query = `query($team: String!, $labels: [String!]!, $after: String) {
  issues(first: 25, after: $after, filter: { team: { key: { eq: $team } }, labels: { some: { name: { in: $labels } } } }) {
    nodes { identifier title url state { name } labels(first: 50) { nodes { name } } comments(first: 100) { nodes { id body createdAt parentId } pageInfo { hasNextPage } } }
    pageInfo { hasNextPage endCursor }
  }
}`

// The Queue's reads (R9 to R11): Linear refuses a query over 10,000 points and a connection
// multiplies its nodes' points by its size, so each asks for one connection of 250 nodes.
const priorityQuery = `query($team: String!, $numbers: [Float!]!, $after: String) {
  issues(first: 250, after: $after, filter: { team: { key: { eq: $team } }, number: { in: $numbers } }) {
    nodes { identifier priority project { priority } }
    pageInfo { hasNextPage endCursor }
  }
}`
const projectsQuery = `query($team: String!, $after: String) {
  projects(first: 250, after: $after, filter: { accessibleTeams: { some: { key: { eq: $team } } }, status: { type: { nin: ["completed", "canceled"] } } }) {
    nodes { id name priority status { name } }
    pageInfo { hasNextPage endCursor }
  }
}`
const openQuery = `query($projects: [ID!]!, $after: String) {
  issues(first: 250, after: $after, filter: { project: { id: { in: $projects } }, state: { type: { nin: ["completed", "canceled"] } } }) {
    nodes { identifier title priority state { name type } project { id } }
    pageInfo { hasNextPage endCursor }
  }
}`
const projectPriorityMutation = `mutation($id: String!, $priority: Int!) {
  projectUpdate(id: $id, input: { priority: $priority }) { success }
}`
const issuePriorityMutation = `mutation($id: String!, $priority: Int!) {
  issueUpdate(id: $id, input: { priority: $priority }) { success }
}`
const teamTriageQuery = `query($team: String!) {
  teams(first: 1, filter: { key: { eq: $team } }) {
    nodes { id triageState { id } states(first: 50) { nodes { id name type } } }
  }
}`
const issueCreateMutation = `mutation($teamId: String!, $stateId: String, $title: String!, $description: String!) {
  issueCreate(input: { teamId: $teamId, stateId: $stateId, title: $title, description: $description }) {
    success
    issue { identifier }
  }
}`
const issueIdQuery = `query($id: String!) {
  issue(id: $id) { id }
}`
const commentCreateMutation = `mutation($issueId: String!, $body: String!, $parentId: String) {
  commentCreate(input: { issueId: $issueId, body: $body, parentId: $parentId }) {
    success
    comment { id }
  }
}`

const cut = (max: number) => z.string().transform((s) => s.slice(0, max))
const Priority = z.int().min(0).max(4)
const PageInfo = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() })
const issuesOf = <T extends z.ZodType>(node: T) =>
  z.object({ data: z.object({ issues: z.object({ nodes: z.array(node), pageInfo: PageInfo }) }) })
const PriorityPage = issuesOf(
  z.object({ identifier: z.string(), priority: Priority, project: z.object({ priority: Priority }).nullable() }),
)
const ProjectsPage = z.object({
  data: z.object({
    projects: z.object({
      nodes: z.array(
        z.object({
          id: z.string(),
          name: cut(maxProjectTitle),
          priority: Priority,
          status: z.object({ name: cut(50) }),
        }),
      ),
      pageInfo: PageInfo,
    }),
  }),
})
const OpenPage = issuesOf(
  z.object({
    identifier: QaIssueId,
    title: cut(maxProjectTitle),
    priority: Priority,
    state: z.object({ name: cut(50), type: z.string() }),
    project: z.object({ id: z.string() }).nullable(),
  }),
)
const ProjectUpdateReply = z.object({ data: z.object({ projectUpdate: z.object({ success: z.boolean() }) }) })
const IssueUpdateReply = z.object({ data: z.object({ issueUpdate: z.object({ success: z.boolean() }) }) })
const TeamTriageReply = z.object({
  data: z.object({
    teams: z.object({
      nodes: z.array(
        z.object({
          id: z.string(),
          triageState: z.object({ id: z.string() }).nullable().optional(),
          states: z.object({ nodes: z.array(z.object({ id: z.string(), name: z.string(), type: z.string() })) }),
        }),
      ),
    }),
  }),
})
const IssueCreateReply = z.object({
  data: z.object({
    issueCreate: z.object({
      success: z.boolean(),
      issue: z.object({ identifier: QaIssueId }).nullable(),
    }),
  }),
})
const IssueIdReply = z.object({
  data: z.object({ issue: z.object({ id: z.string() }).nullable() }),
})
const CommentCreateReply = z.object({
  data: z.object({
    commentCreate: z.object({
      success: z.boolean(),
      comment: z.object({ id: z.uuid() }).nullable(),
    }),
  }),
})
const Page = z.object({
  data: z.object({
    issues: z.object({
      nodes: z.array(
        z.object({
          identifier: z.string(),
          title: cut(maxProjectTitle),
          url: z.string(),
          state: z.object({ name: z.string() }),
          labels: z.object({ nodes: z.array(z.object({ name: z.string() })) }),
          comments: z.object({
            nodes: z.array(
              z.object({
                id: z.string(),
                body: cut(maxQaText),
                createdAt: z.iso.datetime(),
                parentId: z.string().nullable(),
              }),
            ),
            pageInfo: z.object({ hasNextPage: z.boolean() }),
          }),
        }),
      ),
      pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
    }),
  }),
})

const codeOf = (thrown: unknown) =>
  thrown instanceof Error && 'code' in thrown && typeof thrown.code === 'string' ? thrown.code : 'unknown'

/** The key, from a regular file that only its owner can read; else the fault `failed` (500) with its code. */
async function keyOf(file: string): Promise<Result<string, LinearFault>> {
  try {
    const stat = await lstat(file)
    if (!stat.isFile() || (stat.mode & 0o077) !== 0) return err({ reason: 'failed', code: 'EMODE' })
    const key = (await readFile(file, 'utf8')).trim()
    return key === '' ? err({ reason: 'failed', code: 'EKEY' }) : ok(key)
  } catch (thrown) {
    return err({ reason: 'failed', code: codeOf(thrown) })
  }
}

/** One page, or the fault: a key Linear refuses is `failed`, a busy or down Linear `unavailable`. */
async function pageOf<T>(
  send: typeof fetch,
  key: string,
  request: { readonly query: string; readonly variables: Record<string, unknown> },
  schema: z.ZodType<T>,
  timeoutMs: number,
): Promise<Result<T, LinearFault>> {
  let res: Response
  try {
    res = await send(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: key },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (thrown) {
    const timedOut = thrown instanceof Error && thrown.name === 'TimeoutError'
    return err({ reason: 'unavailable', code: timedOut ? 'timeout' : 'fetch' })
  }
  const code = `http-${String(res.status)}`
  if (res.status === 401 || res.status === 403) return err({ reason: 'failed', code })
  if (res.status === 429 || res.status >= 500) return err({ reason: 'unavailable', code })
  if (res.status !== 200) return err({ reason: 'badReply', code })
  const body: unknown = await res.json().catch(() => undefined)
  if (body === undefined) return err({ reason: 'badReply', code: 'json' })
  if (typeof body === 'object' && body !== null && 'errors' in body) return err({ reason: 'badReply', code: 'graphql' })
  const page = schema.safeParse(body)
  return page.success ? ok(page.data) : err({ reason: 'badReply', code: 'schema' })
}

type Connection<N> = { readonly nodes: readonly N[]; readonly pageInfo: z.infer<typeof PageInfo> }

/** Each node of a connection, page by page; past `maxPages` the fault `too-many`, as a cut list would give a wrong answer. */
async function allPages<N>(
  read: (after: string | null) => Promise<Result<Connection<N>, LinearFault>>,
): Promise<Result<N[], LinearFault>> {
  const all: N[] = []
  let after: string | null = null
  for (let n = 0; n < maxPages; n++) {
    const page = await read(after)
    if (!page.ok) return page
    all.push(...page.value.nodes)
    if (!page.value.pageInfo.hasNextPage) return ok(all)
    after = page.value.pageInfo.endCursor
  }
  return err({ reason: 'badReply', code: 'too-many' })
}

export function createLinearIssues({
  keyFile,
  fetch: send = fetch,
  timeoutMs = 10_000,
}: {
  readonly keyFile: string
  readonly fetch?: typeof fetch
  readonly timeoutMs?: number
}): LinearIssues {
  return {
    async qaIssues(team, labels) {
      const key = await keyOf(keyFile)
      if (!key.ok) return key
      const issues: LinearIssue[] = []
      let after: string | null = null
      for (let n = 0; n < maxPages; n++) {
        const request: { query: string; variables: Record<string, unknown> } = {
          query,
          variables: { team, labels: [...labels], after },
        }
        const read: Result<z.infer<typeof Page>, LinearFault> = await pageOf(send, key.value, request, Page, timeoutMs)
        if (!read.ok) return read
        const page = read.value.data.issues
        // An issue's newest ask can be past its first 100 comments, so a longer thread is no answer to guess from.
        if (page.nodes.some((i) => i.comments.pageInfo.hasNextPage))
          return err({ reason: 'badReply', code: 'comments' })
        for (const i of page.nodes)
          issues.push({
            key: i.identifier,
            title: i.title,
            url: i.url,
            state: i.state.name,
            labels: i.labels.nodes.map((l) => l.name),
            comments: i.comments.nodes,
          })
        if (!page.pageInfo.hasNextPage) return ok(issues)
        after = page.pageInfo.endCursor
      }
      return err({ reason: 'badReply', code: 'too-many' })
    },
    async queue(team, keys) {
      const key = await keyOf(keyFile)
      if (!key.ok) return key
      const numbers = keys.flatMap((k) => (k.startsWith(`${team}-`) ? [Number(k.slice(team.length + 1))] : []))
      const post = <T>(query: string, variables: Record<string, unknown>, schema: z.ZodType<T>) =>
        pageOf(send, key.value, { query, variables }, schema, timeoutMs)
      const issues = await allPages(async (after) => {
        const read = numbers.length === 0 ? ok(null) : await post(priorityQuery, { team, numbers, after }, PriorityPage)
        if (!read.ok) return read
        return ok(read.value?.data.issues ?? { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } })
      })
      if (!issues.ok) return issues
      const projects = await allPages(async (after) => {
        const read = await post(projectsQuery, { team, after }, ProjectsPage)
        return read.ok ? ok(read.value.data.projects) : read
      })
      if (!projects.ok) return projects
      const ids = projects.value.map((p) => p.id)
      const open = await allPages(async (after) => {
        const read = ids.length === 0 ? ok(null) : await post(openQuery, { projects: ids, after }, OpenPage)
        if (!read.ok) return read
        return ok(read.value?.data.issues ?? { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } })
      })
      if (!open.ok) return open
      const priorities = new Map<string, IssuePriority>(
        issues.value.map((i) => [i.identifier, { issue: i.priority, project: i.project?.priority ?? 0 }]),
      )
      const listed: LinearProject[] = projects.value.map((p) => {
        const mine = open.value.filter((i) => i.project?.id === p.id)
        return {
          id: p.id,
          name: p.name,
          status: p.status.name,
          priority: p.priority,
          openIssues: mine.length,
          issues: mine
            .filter((i) => i.state.type === 'backlog' || i.state.type === 'unstarted')
            .map((i) => ({ key: i.identifier, title: i.title, state: i.state.name, priority: i.priority })),
        }
      })
      return ok({ priorities, projects: listed })
    },
    async setProjectPriority(projectId, priority) {
      const key = await keyOf(keyFile)
      if (!key.ok) return key
      const res = await pageOf(
        send,
        key.value,
        { query: projectPriorityMutation, variables: { id: projectId, priority } },
        ProjectUpdateReply,
        timeoutMs,
      )
      if (!res.ok) return res
      return res.value.data.projectUpdate.success ? ok(undefined) : err({ reason: 'badReply', code: 'mutation' })
    },
    async setIssuePriority(issueKey, priority) {
      const key = await keyOf(keyFile)
      if (!key.ok) return key
      const res = await pageOf(
        send,
        key.value,
        { query: issuePriorityMutation, variables: { id: issueKey, priority } },
        IssueUpdateReply,
        timeoutMs,
      )
      if (!res.ok) return res
      return res.value.data.issueUpdate.success ? ok(undefined) : err({ reason: 'badReply', code: 'mutation' })
    },
    async createTriageIssue(team, { title, description }) {
      const key = await keyOf(keyFile)
      if (!key.ok) return key
      const teamRead = await pageOf(
        send,
        key.value,
        { query: teamTriageQuery, variables: { team } },
        TeamTriageReply,
        timeoutMs,
      )
      if (!teamRead.ok) return teamRead
      const node = teamRead.value.data.teams.nodes[0]
      if (node === undefined) return err({ reason: 'badReply', code: 'no-team' })
      const stateId =
        node.triageState?.id ??
        node.states.nodes.find((s) => s.type === 'triage' || s.name.toLowerCase() === 'triage')?.id ??
        null
      const created = await pageOf(
        send,
        key.value,
        { query: issueCreateMutation, variables: { teamId: node.id, stateId, title, description } },
        IssueCreateReply,
        timeoutMs,
      )
      if (!created.ok) return created
      const issue = created.value.data.issueCreate.issue
      if (!created.value.data.issueCreate.success || issue === null)
        return err({ reason: 'badReply', code: 'mutation' })
      return ok(issue.identifier)
    },
    async createComment(issueKey, body, parentId = null) {
      const key = await keyOf(keyFile)
      if (!key.ok) return key
      const found = await pageOf(
        send,
        key.value,
        { query: issueIdQuery, variables: { id: issueKey } },
        IssueIdReply,
        timeoutMs,
      )
      if (!found.ok) return found
      const issueId = found.value.data.issue?.id
      if (issueId === undefined) return err({ reason: 'badReply', code: 'no-issue' })
      const created = await pageOf(
        send,
        key.value,
        { query: commentCreateMutation, variables: { issueId, body, parentId } },
        CommentCreateReply,
        timeoutMs,
      )
      if (!created.ok) return created
      const comment = created.value.data.commentCreate.comment
      if (!created.value.data.commentCreate.success || comment === null)
        return err({ reason: 'badReply', code: 'mutation' })
      return ok(comment.id)
    },
  }
}
