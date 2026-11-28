// API tests of /api/projects/:slug/queue (f-008 increment four), in process
// with a fake Linear and the projects service's reads stubbed.
import { ErrorBody, MachineId, QueueResponse } from '@bridge/contract'
import { err } from '@bridge/shared'
import { describe, expect, it } from 'vitest'
import { createFakeAgents } from '../adapters/fakeAgents.ts'
import { createFakeLinear } from '../adapters/fakeLinear.ts'
import { contractQueues } from '../adapters/linearPortContract.ts'
import { createApp } from '../app.ts'
import { memoryLogger } from '../logger.ts'
import type { ProjectFault } from '../services/projects.ts'
import { createQueue } from '../services/queue.ts'
import { queueBrain, queueProjects } from '../services/queueFixtures.ts'

function setup(projects = queueProjects()) {
  const { log, text } = memoryLogger()
  const queue = createQueue({ brain: queueBrain, projects, linear: createFakeLinear({}, contractQueues) })
  const app = createApp({ agents: createFakeAgents(MachineId.parse('mac-mini')), owner: 'owner', log, queue })
  const get = (path: string) => app.request(`/api/projects/${path}`, { headers: { Host: '127.0.0.1:5181' } })
  return { get, text }
}

describe('GET /api/projects/:slug/queue', () => {
  it('answers the Queue, checked by the contract', async () => {
    const res = await setup().get('example-project/queue')
    expect(res.status).toBe(200)
    const queue = QueueResponse.parse(await res.json())
    expect([queue.linear, queue.inProgress.length, queue.upNext.length]).toEqual(['ok', 5, 1])
  })
  it('answers 200 on an owners fault and logs its code only', async () => {
    const { get, text } = setup(queueProjects({ reason: 'failed', code: 'herdr-unreachable' }))
    const res = await get('example-project/queue')
    expect(res.status).toBe(200)
    expect(QueueResponse.parse(await res.json()).inProgress.every((p) => p.owner === null)).toBe(true)
    expect(text()).toContain('queue owners failed')
    expect(text()).toContain('herdr-unreachable')
    expect(text()).not.toContain('ncc-2-low')
  })
  it('answers 404 for no project or a bad slug, and 500 for a fault of the PR read', async () => {
    const { get } = setup()
    expect([(await get('no-project/queue')).status, (await get('Bad%20Slug/queue')).status]).toEqual([404, 404])
    const fault: ProjectFault = { reason: 'failed', code: 'EIO' }
    const broken = setup(queueProjects(undefined, () => Promise.resolve(err(fault))))
    const res = await broken.get('example-project/queue')
    expect([res.status, ErrorBody.parse(await res.json()).error.kind]).toEqual([500, 'internal'])
    expect(broken.text()).toContain('EIO')
  })
})
