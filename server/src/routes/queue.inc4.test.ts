// Queue priority writes and Move to Linear routes (f-008 increment four, R12–R14).
import { MachineId, ProjectSlug, QueueResponse } from '@bridge/contract'
import { ok } from '@bridge/shared'
import { describe, expect, it } from 'vitest'
import { createFakeLinear } from '../adapters/fakeLinear.ts'
import { createApp } from '../app.ts'
import { createFakeAgents } from '../adapters/fakeAgents.ts'
import { createLogger } from '../logger.ts'
import type { BrainProjects, ProjectRecord, Projects } from '../services/projects.ts'
import { createQueue } from '../services/queue.ts'

const owner = 'owner@example.test'
const log = createLogger({ write: () => undefined }, 'fatal')

const slug = ProjectSlug.parse('demo')
const noTeamSlug = ProjectSlug.parse('local-only')

const records: ProjectRecord[] = [
  {
    slug,
    name: 'Demo',
    purpose: 'Test',
    icon: null,
    repositories: [{ id: 'app', role: 'App', github: { owner: 'org', name: 'app' } }],
    linearTeam: 'NCC',
  },
  {
    slug: noTeamSlug,
    name: 'Local Only',
    purpose: 'No team',
    icon: null,
    repositories: [{ id: 'app', role: 'App', github: { owner: 'org', name: 'app' } }],
  },
]

const brain: BrainProjects = {
  list: () => Promise.resolve(ok(records)),
  ideas: () => Promise.resolve(ok([])),
}

const projects: Pick<Projects, 'get' | 'owners'> = {
  get: (s) => {
    const rec = records.find((r) => r.slug === s)
    if (rec === undefined) return Promise.resolve(ok('notFound' as const))
    return Promise.resolve(
      ok({
        project: { slug: rec.slug, name: rec.name, purpose: rec.purpose, icon: null, pinned: false },
        repositories: [...rec.repositories],
        queue: {
          inProgress: [
            {
              repository: 'app',
              number: 10,
              title: 'Tracked PR',
              url: 'https://github.com/org/app/pull/10',
              branch: 'feat/ncc-1-tracked',
              status: 'inReview',
              updatedAt: '2026-11-30T10:00:00Z',
            },
            {
              repository: 'app',
              number: 11,
              title: 'Local PR',
              url: 'https://github.com/org/app/pull/11',
              branch: 'chore/local-fix',
              status: 'draft',
              updatedAt: '2026-11-30T11:00:00Z',
            },
          ],
          unread: [],
        },
      }),
    )
  },
  owners: () => Promise.resolve(ok(new Map())),
}

describe('Queue write routes (R12–R14)', () => {
  const makeApp = () => {
    const linear = createFakeLinear(
      {},
      {
        NCC: {
          priorities: { 'NCC-1': { issue: 3, project: 2 } },
          projects: [
            {
              id: 'proj-1',
              name: 'Milestone',
              status: 'Planned',
              priority: 3,
              openIssues: 1,
              issues: [{ key: 'NCC-2', title: 'Next task', state: 'Todo', priority: 4 }],
            },
          ],
        },
      },
    )
    const changed: string[] = []
    const queue = createQueue({ brain, projects, linear })
    queue.watch((s) => changed.push(s))
    const app = createApp({ agents: createFakeAgents(MachineId.parse('mac')), owner, log, queue })
    return { app, linear, changed }
  }

  const headers = { 'Content-Type': 'application/json', 'Tailscale-User-Login': owner }

  it('updates Linear project, Linear issue and local PR priorities and emits queue.changed (R12)', async () => {
    const { app, changed } = makeApp()
    const initial = QueueResponse.parse(await (await app.request('/api/projects/demo/queue', { headers })).json())
    const localPr = initial.inProgress.find((p) => p.kind === 'local')
    const trackedPr = initial.inProgress.find((p) => p.kind === 'pull')
    const proj = initial.upNext[0]
    expect(localPr).toBeDefined()
    expect(trackedPr).toBeDefined()
    expect(proj).toBeDefined()

    // Update local PR priority
    const res1 = await app.request('/api/projects/demo/queue/priority', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ item: localPr!.id, priority: 1 }),
    })
    expect(res1.status).toBe(200)
    const q1 = QueueResponse.parse(await res1.json())
    expect(q1.inProgress.find((p) => p.id === localPr!.id)?.priority).toBe(1)

    // Update Linear project priority
    const res2 = await app.request('/api/projects/demo/queue/priority', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ item: proj!.id, priority: 1 }),
    })
    expect(res2.status).toBe(200)
    const q2 = QueueResponse.parse(await res2.json())
    expect(q2.upNext[0]?.priority).toBe(1)

    // Update Linear issue priority via PR
    const res3 = await app.request('/api/projects/demo/queue/priority', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ item: trackedPr!.id, priority: 2 }),
    })
    expect(res3.status).toBe(200)
    const q3 = QueueResponse.parse(await res3.json())
    expect(q3.inProgress.find((p) => p.id === trackedPr!.id)?.priority).toBe(2)
    expect(changed).toEqual(['demo', 'demo', 'demo'])
  })

  it('moves a local PR into Linear Triage and shows its new issue ID on subsequent reads (R13)', async () => {
    const { app, linear } = makeApp()
    const initial = QueueResponse.parse(await (await app.request('/api/projects/demo/queue', { headers })).json())
    const localPr = initial.inProgress.find((p) => p.kind === 'local')!

    const res = await app.request(`/api/projects/demo/queue/local/${localPr.id}/linear`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    })
    expect(res.status).toBe(201)
    const body = (await res.json()) as { issue: string }
    expect(body.issue).toBe('NCC-500')
    expect(linear.created).toEqual([
      {
        team: 'NCC',
        title: 'Local PR',
        description: 'https://github.com/org/app/pull/11',
        issue: 'NCC-500',
      },
    ])

    const after = QueueResponse.parse(await (await app.request('/api/projects/demo/queue', { headers })).json())
    const moved = after.inProgress.find((p) => p.id === localPr.id)
    expect(moved?.kind).toBe('pull')
    expect(moved?.issue).toBe('NCC-500')
  })

  it('answers 409 noTeam when Move to Linear runs on a project with no Linear team (R14)', async () => {
    const { app } = makeApp()
    const initial = QueueResponse.parse(await (await app.request('/api/projects/local-only/queue', { headers })).json())
    const localPr = initial.inProgress[0]!
    const res = await app.request(`/api/projects/local-only/queue/local/${localPr.id}/linear`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: { kind: 'project-not-ready', state: 'noTeam' } })
  })
})
