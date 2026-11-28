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

/** The Queue's read (R9 to R11): the priorities of the PRs' issues and the team's open projects with their issues. */
const queueQuery = `query($team: String!, $numbers: [Float!]!) {
  issues(first: 100, filter: { team: { key: { eq: $team } }, number: { in: $numbers } }) {
    nodes { identifier priority project { priority } }
  }
  projects(first: 100, filter: { accessibleTeams: { some: { key: { eq: $team } } }, status: { type: { nin: ["completed", "canceled"] } } }) {
    nodes { id name priority status { name } issues(first: 250, filter: { state: { type: { nin: ["completed", "canceled"] } } }) { nodes { identifier title priority state { name type } } pageInfo { hasNextPage } } }
    pageInfo { hasNextPage }
  }
}`

const cut = (max: number) => z.string().transform((s) => s.slice(0, max))
const Priority = z.int().min(0).max(4)
const QueuePage = z.object({
  data: z.object({
    issues: z.object({
      nodes: z.array(
        z.object({ identifier: z.string(), priority: Priority, project: z.object({ priority: Priority }).nullable() }),
      ),
    }),
    projects: z.object({
      nodes: z.array(
        z.object({
          id: z.string(),
          name: cut(maxProjectTitle),
          priority: Priority,
          status: z.object({ name: cut(50) }),
          issues: z.object({
            nodes: z.array(
              z.object({
                identifier: QaIssueId,
                title: cut(maxProjectTitle),
                priority: Priority,
                state: z.object({ name: cut(50), type: z.string() }),
              }),
            ),
            pageInfo: z.object({ hasNextPage: z.boolean() }),
          }),
        }),
      ),
      pageInfo: z.object({ hasNextPage: z.boolean() }),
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
      const read = await pageOf(
        send,
        key.value,
        { query: queueQuery, variables: { team, numbers } },
        QueuePage,
        timeoutMs,
      )
      if (!read.ok) return read
      const { issues, projects } = read.value.data
      // A count or a list past one page would be wrong, so it is no answer.
      if (projects.pageInfo.hasNextPage || projects.nodes.some((p) => p.issues.pageInfo.hasNextPage))
        return err({ reason: 'badReply', code: 'too-many' })
      const priorities = new Map<string, IssuePriority>(
        issues.nodes.map((i) => [i.identifier, { issue: i.priority, project: i.project?.priority ?? 0 }]),
      )
      const open: LinearProject[] = projects.nodes.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status.name,
        priority: p.priority,
        openIssues: p.issues.nodes.length,
        issues: p.issues.nodes
          .filter((i) => i.state.type === 'backlog' || i.state.type === 'unstarted')
          .map((i) => ({ key: i.identifier, title: i.title, state: i.state.name, priority: i.priority })),
      }))
      return ok({ priorities, projects: open })
    },
  }
}
