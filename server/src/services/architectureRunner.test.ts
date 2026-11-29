import {
  type ArchitectureModel,
  ArchitectureScope,
  type ProjectRepository,
  ProjectSlug,
  RepositoryId,
} from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import { describe, expect, it, vi } from 'vitest'
import { createSnapshotRunner, type SnapshotReader } from './architectureRunner.ts'
import type { ProjectFault, SnapshotSource } from './projects.ts'
import { createSnapshotLock } from './snapshotLock.ts'
import { createFakeSystemFacts } from '../adapters/fakeSystemFacts.ts'
import { sampleFacts } from '../adapters/systemFactsContract.ts'

const model: ArchitectureModel = {
  view: 'container',
  parts: [{ id: 'web', name: 'web', shape: 'package', ours: true, typeLine: 'web' }],
  boundaries: [],
  arrows: [],
  stack: [],
}
const repo = RepositoryId.parse('the-repo')
const onGithub = [{ id: repo, role: 'the app', github: { owner: 'owner', name: 'the-repo' } }]
const slug = ProjectSlug.parse('example-project')
const key = { slug, scope: repo }
const commit = 'a'.repeat(40)

function setup(reader: SnapshotReader = { read: () => Promise.resolve(ok(model)) }) {
  const sync = vi.fn<SnapshotSource['sync']>(() => Promise.resolve(ok({ dir: '/snapshots/owner/the-repo', commit })))
  const lock = createSnapshotLock()
  const facts = createFakeSystemFacts()
  return {
    sync,
    lock,
    facts,
    runner: createSnapshotRunner({ snapshots: { sync }, lock, reader, facts, machineId: 'mac-mini' }),
  }
}

describe('createSnapshotRunner', () => {
  it("reads a repository's diagram from its synced snapshot, with the snapshot's commit", async () => {
    const read = vi.fn<SnapshotReader['read']>(() => Promise.resolve(ok(model)))
    const { runner, sync } = setup({ read })
    expect(await runner.run({ ...key, repositories: onGithub })).toEqual(ok({ model, commit }))
    expect(sync).toHaveBeenCalledWith({ owner: 'owner', name: 'the-repo' })
    expect(read).toHaveBeenCalledWith('/snapshots/owner/the-repo', [])
  })

  it("gives the reader the IDs of the project's other repositories", async () => {
    const read = vi.fn<SnapshotReader['read']>(() => Promise.resolve(ok(model)))
    const { runner } = setup({ read })
    const library = { id: RepositoryId.parse('the-library'), role: 'the library', github: null }
    await runner.run({ ...key, repositories: [...onGithub, library] })
    expect(read).toHaveBeenCalledWith('/snapshots/owner/the-repo', ['the-library'])
  })

  it('holds the snapshot lock, so a drift run of that snapshot waits for the read', async () => {
    type Read = Result<ArchitectureModel, ProjectFault>
    let finish: (read: Read) => void = () => undefined
    const reading = new Promise<Read>((resolve) => {
      finish = resolve
    })
    const { runner, lock } = setup({ read: () => reading })
    const order: string[] = []
    const run = runner.run({ ...key, repositories: onGithub }).then(() => order.push('diagram'))
    await Promise.resolve()
    const drift = lock.hold('owner/the-repo', () => {
      order.push('drift')
      return Promise.resolve()
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(order).toEqual([])
    finish(ok(model))
    await Promise.all([run, drift])
    expect(order).toEqual(['diagram', 'drift'])
  })

  it('fails a repository off GitHub and one not listed, and passes a sync or read fault on, also for @system', async () => {
    const { runner, sync } = setup({ read: () => Promise.resolve(err({ reason: 'failed', code: 'too-large' })) })
    const code = async (scope: string, repositories: readonly ProjectRepository[] = onGithub) => {
      const ran = await runner.run({ slug, scope: ArchitectureScope.parse(scope), repositories })
      return ran.ok ? 'ok' : ran.error.code
    }
    expect(await code('@system')).toBe('too-large')
    expect(await code('the-repo', [{ id: repo, role: 'the app', github: null }])).toBe('no-github')
    expect(await code('the-repo', [])).toBe('no-repository')
    expect(await code('the-repo')).toBe('too-large')
    sync.mockResolvedValueOnce(err({ reason: 'failed', code: 'EGIT' }))
    expect(await code('the-repo')).toBe('EGIT')
  })

  it('joins @system from each GitHub repository, one lock at a time, with the facts and the first commit', async () => {
    const lib = RepositoryId.parse('the-lib')
    const both = [...onGithub, { id: lib, role: 'the library', github: { owner: 'owner', name: 'the-lib' } }]
    const web: ArchitectureModel = {
      ...model,
      parts: [{ id: 'p0', name: 'web/', shape: 'webApp', ours: true, typeLine: 'Web app' }],
    }
    const read = vi.fn<SnapshotReader['read']>(() => Promise.resolve(ok(web)))
    const { runner, sync, facts } = setup({ read })
    sync.mockResolvedValueOnce(ok({ dir: '/snapshots/owner/the-repo', commit }))
    sync.mockResolvedValueOnce(ok({ dir: '/snapshots/owner/the-lib', commit: 'b'.repeat(40) }))
    facts.set(slug, { ...sampleFacts, arrows: [{ from: 'proxy', to: 'the-repo/web', label: 'serves' }], notes: {} })
    const ran = await runner.run({ slug, scope: ArchitectureScope.parse('@system'), repositories: both })
    if (!ran.ok) throw new Error(ran.error.code)
    expect(ran.value.commit).toBe(commit)
    expect(sync.mock.calls).toEqual([[{ owner: 'owner', name: 'the-repo' }], [{ owner: 'owner', name: 'the-lib' }]])
    expect(ran.value.model.parts.map((p) => p.id)).toEqual(['the-repo/web', 'the-lib/web', 'fact.device', 'fact.proxy'])
    expect(ran.value.model.boundaries).toEqual([{ id: 'm0', label: 'Mac (mac-mini)', kind: 'machine' }])
  })

  it('fails @system on bad facts before any sync, and with no repository on GitHub', async () => {
    const { runner, sync, facts } = setup()
    const system = ArchitectureScope.parse('@system')
    facts.set(slug, 'bad')
    expect(await runner.run({ slug, scope: system, repositories: onGithub })).toEqual(
      err({ reason: 'failed', code: 'bad-facts' }),
    )
    expect(sync).not.toHaveBeenCalled()
    facts.set(slug, null)
    expect(
      await runner.run({ slug, scope: system, repositories: [{ id: repo, role: 'the app', github: null }] }),
    ).toEqual(err({ reason: 'failed', code: 'no-github' }))
  })
})
