// The Architecture runner on the server's snapshots (f-008 increment two, A1b):
// a repository scope syncs that repository's snapshot and reads its diagram from
// the snapshot's files, both under the snapshot's lock, which the drift check
// holds too. The commit is the snapshot's. A repository off GitHub has no
// snapshot ('no-github'). `@system` (A2, NCC-210) reads each GitHub
// repository's model the same way, one lock at a time, and joins them with the
// brain's System facts; its commit is the first one's, the project's own
// repository in `project.yaml` order. A fault is its code only.
import { type ArchitectureModel, type ProjectRepository, type ProjectSlug, systemScope } from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import type { ArchitectureRunner } from './architecture.ts'
import type { ProjectFault, SnapshotSource } from './projects.ts'
import type { SystemFactsSource } from './systemFacts.ts'
import { type RepositoryModel, systemModelOf } from './systemDiagram.ts'
import { type SnapshotLock, snapshotKey } from './snapshotLock.ts'

/** Reads a diagram from a snapshot folder (for the adapters only), with the IDs of the project's other repositories. */
export type SnapshotReader = {
  read(dir: string, others?: readonly string[]): Promise<Result<ArchitectureModel, ProjectFault>>
}

export function createSnapshotRunner({
  snapshots,
  lock,
  reader,
  facts,
  machineId,
}: {
  readonly snapshots: SnapshotSource
  readonly lock: SnapshotLock
  readonly reader: SnapshotReader
  readonly facts: SystemFactsSource
  readonly machineId: string
}): ArchitectureRunner {
  type Read = Result<{ readonly model: ArchitectureModel; readonly commit: string }, ProjectFault>
  const readRepository = (scope: string, repositories: readonly ProjectRepository[]): Promise<Read> => {
    const github = repositories.find((r) => r.id === scope)?.github
    if (github === undefined) return Promise.resolve(err({ reason: 'failed', code: 'no-repository' }))
    if (github === null) return Promise.resolve(err({ reason: 'failed', code: 'no-github' }))
    return lock.hold(snapshotKey(github), async () => {
      const snapshot = await snapshots.sync(github)
      if (!snapshot.ok) return snapshot
      const others = repositories.flatMap((r) => (r.id === scope ? [] : [r.id]))
      const model = await reader.read(snapshot.value.dir, others)
      if (!model.ok) return model
      return ok({ model: model.value, commit: snapshot.value.commit })
    })
  }
  const runSystem = async (slug: ProjectSlug, repositories: readonly ProjectRepository[]): Promise<Read> => {
    const known = await facts.read(slug)
    if (!known.ok) return known
    const models: RepositoryModel[] = []
    let commit: string | null = null
    // One repository at a time, so the run holds one snapshot lock at a time; one off GitHub has no snapshot.
    for (const r of repositories) {
      if (r.github === null) continue
      const read = await readRepository(r.id, repositories)
      if (!read.ok) return read
      models.push({ id: r.id, model: read.value.model })
      commit ??= read.value.commit
    }
    if (commit === null) return err({ reason: 'failed', code: 'no-github' })
    const model = systemModelOf(models, known.value, machineId)
    return model.ok ? ok({ model: model.value, commit }) : model
  }
  return {
    // A repository scope returns its read as it is, with no async step more, so a lock waiter keeps its order.
    run: ({ slug, scope, repositories }) =>
      scope === systemScope ? runSystem(slug, repositories) : readRepository(scope, repositories),
  }
}
