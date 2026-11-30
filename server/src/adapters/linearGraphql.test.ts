// The Linear GraphQL adapter, with a stub fetch that answers as Linear and a
// made-up key file: no real Linear call.
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { maxProjectTitle, maxQaText } from '@bridge/contract'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createLinearIssues } from './linearGraphql.ts'
import { contractQueues, contractTeams, linearPortContract } from './linearPortContract.ts'

const key = 'made-up-key-5150'
let dir: string
let keyFile: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bridge-linear-'))
  keyFile = join(dir, 'linear-api-key')
  await writeFile(keyFile, `${key}\n`, { mode: 0o600 })
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const Body = z.object({
  query: z.string(),
  variables: z.object({ team: z.string(), labels: z.array(z.string()), after: z.string().nullable() }),
})
const QueueBody = z.object({
  query: z.string(),
  variables: z.strictObject({
    team: z.string().optional(),
    numbers: z.array(z.number()).optional(),
    projects: z.array(z.string()).optional(),
    after: z.string().nullable(),
  }),
})

/** The nodes of one Queue read for `contractQueues`; each open issue past the listed ones is in progress. */
function queueNodes({ variables: { team, numbers, projects } }: z.infer<typeof QueueBody>): object[] {
  if (numbers !== undefined)
    return Object.entries(contractQueues[team ?? '']?.priorities ?? {})
      .filter(([key]) => numbers.includes(Number(key.split('-')[1])))
      .map(([identifier, p]) => ({
        identifier,
        priority: p.issue,
        project: p.project === 0 ? null : { priority: p.project },
      }))
  if (projects === undefined)
    return (contractQueues[team ?? '']?.projects ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      priority: p.priority,
      status: { name: p.status },
    }))
  return Object.values(contractQueues)
    .flatMap((q) => q.projects)
    .filter((p) => projects.includes(p.id))
    .flatMap((p) => {
      const node = (identifier: string, title: string, priority: number, state: object) => ({
        identifier,
        title,
        priority,
        state,
        project: { id: p.id },
      })
      const waiting = p.issues.map((i) =>
        node(i.key, i.title, i.priority, { name: i.state, type: i.state === 'Todo' ? 'unstarted' : 'backlog' }),
      )
      const started = Array.from({ length: p.openIssues - p.issues.length }, (_, n) =>
        node(`NCC-${String(90 + n)}`, 't', 0, { name: 'In Progress', type: 'started' }),
      )
      return [...waiting, ...started]
    })
}

/** Linear's answer to one Queue read, one node a page; `endless` gives each page a next page. */
function queueReply(body: z.infer<typeof QueueBody>, endless = false) {
  const nodes = queueNodes(body)
  const at = body.variables.after === null ? 0 : Number(body.variables.after)
  const page = {
    nodes: nodes.slice(at, at + 1),
    pageInfo: { hasNextPage: endless || at + 1 < nodes.length, endCursor: String(at + 1) },
  }
  const issues = body.variables.projects !== undefined || body.variables.numbers !== undefined
  return { data: issues ? { issues: page } : { projects: page } }
}
/** The query text of each Queue request the stub answered. */
const queries: string[] = []
type Sent = { url: string; authorization: string | null; query: string; variables: z.infer<typeof Body>['variables'] }

/** A fetch that answers as Linear for `contractTeams`, a page of one issue at a time, and keeps each request. */
function linearStub(sent: Sent[] = []): typeof fetch {
  return (input, init) => {
    const json: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
    const queue = QueueBody.safeParse(json)
    if (queue.success) {
      queries.push(queue.data.query)
      return Promise.resolve(Response.json(queueReply(queue.data)))
    }
    const { query, variables } = Body.parse(json)
    const url = input instanceof Request ? input.url : input.toString()
    sent.push({ url, authorization: new Headers(init?.headers).get('authorization'), query, variables })
    const all = (contractTeams[variables.team] ?? []).filter((i) => i.labels.some((l) => variables.labels.includes(l)))
    const at = variables.after === null ? 0 : Number(variables.after)
    const node = (i: (typeof all)[number]) => ({
      identifier: i.key,
      title: i.title,
      url: i.url,
      state: { name: i.state },
      labels: { nodes: i.labels.map((name) => ({ name })) },
      comments: {
        nodes: i.comments.map((c) => ({
          id: c.id,
          body: c.body,
          createdAt: c.createdAt,
          parentId: c.parentId ?? null,
        })),
        pageInfo: { hasNextPage: false },
      },
    })
    const page = {
      nodes: all.slice(at, at + 1).map(node),
      pageInfo: { hasNextPage: at + 1 < all.length, endCursor: String(at + 1) },
    }
    return Promise.resolve(Response.json({ data: { issues: page } }))
  }
}

linearPortContract(() => createLinearIssues({ keyFile, fetch: linearStub() }))

/**
 * A query's complexity by Linear's published rules (linear.app/developers/rate-limiting): a property is 0.1, an
 * object 1, and a connection (a field with `first`) adds its children times `first`. The total is rounded up.
 */
function complexity(query: string): number {
  const tokens: string[] = query.match(/\([^)]*\)|[{}]|[A-Za-z_$][\w$]*/g) ?? []
  let at = tokens.indexOf('{')
  const selection = (): number => {
    let sum = 0
    at++
    while (at < tokens.length && tokens[at] !== '}') {
      at++
      const args = tokens[at]?.startsWith('(') === true ? tokens[at++] : ''
      if (tokens[at] !== '{') {
        sum += 0.1
        continue
      }
      const first = /\bfirst:\s*(\d+)/.exec(args ?? '')?.[1]
      const children = selection()
      sum += first === undefined ? 1 + children : Number(first) * children
    }
    at++
    return sum
  }
  return Math.ceil(Math.round(selection() * 10) / 10)
}

describe('createLinearIssues', () => {
  it("scores Linear's own examples as its rate-limit page does", () => {
    expect(complexity('query { viewer { name } }')).toBe(2)
    expect(complexity('query { viewer { createdIssues(first: 10) { nodes { id title createdAt } } } }')).toBe(14)
  })

  it('sends a QA query under the limit of 10,000 complexity points that Linear takes (NCC-225)', async () => {
    const sent: Sent[] = []
    await createLinearIssues({ keyFile, fetch: linearStub(sent) }).qaIssues('NCC', ['Branch'])
    const [first] = sent
    if (first === undefined) throw new Error('no request')
    expect(complexity(first.query)).toBe(7715)
    expect(complexity(first.query)).toBeLessThanOrEqual(10_000)
  })

  it('sends the key from the file only in the Authorization header, to api.linear.app', async () => {
    const sent: Sent[] = []
    await createLinearIssues({ keyFile, fetch: linearStub(sent) }).qaIssues('NCC', ['Branch'])
    expect(sent.map((s) => [s.url, s.authorization])).toEqual([['https://api.linear.app/graphql', key]])
    expect(JSON.stringify(sent.map((s) => s.variables))).not.toContain(key)
  })
  it('asks for the parent of each reply as the scalar parentId, as a parent object costs past the complexity limit of Linear (Codex review of #643)', async () => {
    const queries: string[] = []
    const keep: typeof fetch = (input, init) => {
      queries.push(
        typeof init?.body === 'string' ? z.object({ query: z.string() }).parse(JSON.parse(init.body)).query : '',
      )
      return linearStub()(input, init)
    }
    await createLinearIssues({ keyFile, fetch: keep }).qaIssues('NCC', ['Branch'])
    expect(queries[0]).toMatch(/comments\(first: 100\) \{ nodes \{ id body createdAt parentId \}/)
    expect(queries[0]).not.toContain('parent {')
  })
  /** A fetch that answers one page of one issue with `comments`. */
  const oneIssue =
    (title: string, comments: { nodes: object[]; pageInfo: { hasNextPage: boolean } }): typeof fetch =>
    () =>
      Promise.resolve(
        Response.json({
          data: {
            issues: {
              nodes: [
                {
                  identifier: 'NCC-1',
                  title,
                  url: 'https://linear.app/x',
                  state: { name: 'QA' },
                  labels: { nodes: [] },
                  comments,
                },
              ],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        }),
      )
  const comment = { id: 'c', body: 'b'.repeat(20_000), createdAt: '2026-11-27T10:00:00.000Z', parentId: null }
  it('cuts a long title and comment text to the contract limits', async () => {
    const long = oneIssue('t'.repeat(500), { nodes: [comment], pageInfo: { hasNextPage: false } })
    const read = await createLinearIssues({ keyFile, fetch: long }).qaIssues('NCC', ['Branch'])
    expect(read.ok && [read.value[0]?.title.length, read.value[0]?.comments[0]?.body.length]).toEqual([
      maxProjectTitle,
      maxQaText,
    ])
  })
  it('refuses an issue with more than one page of comments, as its newest ask could be past it (Codex review of #607)', async () => {
    const more = oneIssue('t', { nodes: [comment], pageInfo: { hasNextPage: true } })
    expect(await createLinearIssues({ keyFile, fetch: more }).qaIssues('NCC', ['Branch'])).toEqual({
      ok: false,
      error: { reason: 'badReply', code: 'comments' },
    })
  })
  it('asks Linear for one connection of at most 250 nodes in each Queue request, under its 10,000-point limit (Codex P1 of #696)', async () => {
    queries.length = 0
    await createLinearIssues({ keyFile, fetch: linearStub() }).queue('NCC', ['NCC-1', 'NCC-2'])
    expect(queries.length).toBeGreaterThan(3)
    for (const q of queries) expect(q.match(/first: (\d+)/g)).toEqual(['first: 250'])
  })
  it('refuses a Queue read past 10 pages, as a cut list would give a wrong count (Codex P2 of #696)', async () => {
    const endless: typeof fetch = (_input, init) =>
      Promise.resolve(
        Response.json(queueReply(QueueBody.parse(JSON.parse(typeof init?.body === 'string' ? init.body : '{}')), true)),
      )
    expect(await createLinearIssues({ keyFile, fetch: endless }).queue('NCC', ['NCC-1'])).toEqual({
      ok: false,
      error: { reason: 'badReply', code: 'too-many' },
    })
  })
  it('gives each fault a reason and a code, never the key', async () => {
    const answer =
      (res: Response | Error): typeof fetch =>
      () =>
        res instanceof Error ? Promise.reject(res) : Promise.resolve(res)
    const cases = [
      [answer(new Response('', { status: 401 })), 'failed', 'http-401'],
      [answer(new Response('', { status: 503 })), 'unavailable', 'http-503'],
      [answer(new Response('', { status: 429 })), 'unavailable', 'http-429'],
      [answer(new Response('', { status: 400 })), 'badReply', 'http-400'],
      [answer(new Response('not json')), 'badReply', 'json'],
      [answer(Response.json({ errors: [{ message: key }] })), 'badReply', 'graphql'],
      [answer(Response.json({ data: { issues: { nodes: [{ identifier: 1 }] } } })), 'badReply', 'schema'],
      [answer(new Error('getaddrinfo ENOTFOUND')), 'unavailable', 'fetch'],
    ] as const
    for (const [fetch, reason, code] of cases) {
      const read = await createLinearIssues({ keyFile, fetch }).qaIssues('NCC', ['Branch'])
      expect(read).toEqual({ ok: false, error: { reason, code } })
    }
  })
  it('refuses a missing key file and one that others can read, with no request', async () => {
    const sent: Sent[] = []
    expect(
      await createLinearIssues({ keyFile: join(dir, 'none'), fetch: linearStub(sent) }).qaIssues('NCC', ['Main']),
    ).toEqual({ ok: false, error: { reason: 'failed', code: 'ENOENT' } })
    await chmod(keyFile, 0o644)
    expect(await createLinearIssues({ keyFile, fetch: linearStub(sent) }).qaIssues('NCC', ['Main'])).toEqual({
      ok: false,
      error: { reason: 'failed', code: 'EMODE' },
    })
    expect(sent).toEqual([])
  })
})
