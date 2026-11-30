import { ProjectSlug } from '@bridge/contract'
import { err } from '@bridge/shared'
import { describe, expect, it } from 'vitest'
import { createFakeLinear } from '../adapters/fakeLinear.ts'
import { contractQueues } from '../adapters/linearPortContract.ts'
import type { QueueOwners } from './branchOwners.ts'
import type { ProjectFault } from './projects.ts'
import type { LinearIssues } from './qa.ts'
import { createQueue, issueOfBranch } from './queue.ts'
import { queueBrain, queueProjects, slug } from './queueFixtures.ts'

describe('issueOfBranch', () => {
  it("reads the team's issue key that a branch names, else null", () => {
    expect(
      ['dev/ncc-12-queue', 'NCC-007', 'fix/ncc-3', 'xncc-1-a', 'queue-owner-port', 'ncc-'].map((b) =>
        issueOfBranch(b, 'NCC'),
      ),
    ).toEqual(['NCC-12', 'NCC-7', 'NCC-3', null, null, null])
  })
})

describe('createQueue', () => {
  const read = async (linear: LinearIssues | null, owners?: QueueOwners | ProjectFault, s = slug) => {
    const answer = await createQueue({ brain: queueBrain, projects: queueProjects(owners), linear }).read(s)
    if (!answer.ok || answer.value === 'notFound') throw new Error('no queue')
    return answer.value
  }
  const rows = (q: Awaited<ReturnType<typeof read>>) =>
    q.queue.inProgress.map((p) => [p.pull.number, p.kind, p.issue, p.priority, p.owner?.title ?? null])

  it('orders PRs by project priority, then issue priority, then local, with the owner of the repository and branch (R11)', async () => {
    const q = await read(createFakeLinear({}, contractQueues))
    expect([q.queue.linear, q.queue.unread]).toEqual(['ok', ['unread-repo']])
    expect(rows(q)).toEqual([
      [3, 'pull', 'NCC-1', 2, null],
      [1, 'pull', 'NCC-2', 4, null],
      [5, 'pull', 'NCC-2', 4, 'bridge themes'],
      [4, 'pull', 'NCC-9', 0, null],
      [2, 'local', null, 0, null],
    ])
    expect(q.queue.upNext.map((p) => [p.name, p.openIssues, p.issues.map((i) => i.issue)])).toEqual([
      ['Projects app', 3, ['NCC-7', 'NCC-8']],
    ])
    expect(new Set([...q.queue.inProgress, ...q.queue.upNext].map((i) => i.id)).size).toBe(6)
    expect(JSON.stringify(q.queue.inProgress.map((p) => p.id))).not.toContain('the-bridge')
  })
  it('answers noTeam with no Linear read, and notRead on a Linear fault, with the PRs at priority 0 (R14)', async () => {
    const linear = createFakeLinear({}, contractQueues)
    const none = await read(linear, undefined, ProjectSlug.parse('no-team'))
    expect([none.queue.linear, none.queue.upNext, linear.reads(), none.linearFault]).toEqual(['noTeam', [], 0, null])
    expect(none.queue.inProgress.every((p) => p.priority === 0)).toBe(true)
    const failing: LinearIssues = {
      ...linear,
      queue: () => Promise.resolve(err({ reason: 'unavailable', code: 'http-503' })),
    }
    const down = await read(failing)
    expect([down.queue.linear, down.queue.upNext, down.linearFault]).toEqual(['notRead', [], 'http-503'])
    expect(rows(down).map((r) => r.slice(1, 4))).toContainEqual(['pull', 'NCC-1', 0])
    expect((await read(null)).queue.linear).toBe('notRead')
  })
  it('gives each row a null owner on an owners fault, and the code for the log', async () => {
    const q = await read(createFakeLinear({}, contractQueues), { reason: 'failed', code: 'git-git-128' })
    expect([q.queue.inProgress.every((p) => p.owner === null), q.ownersFault]).toEqual([true, 'git-git-128'])
  })
})
