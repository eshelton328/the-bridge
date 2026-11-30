// The port of the Queue's PR owners (R11): the live chat that works in each
// branch's worktree of a project's clones. The adapter makes each clone's
// folder from the project's slug and repository IDs, so no path leaves it.
import type { ProjectSlug, QueueOwner, RepositoryId } from '@bridge/contract'
import type { Result } from '@bridge/shared'

/** Why the owners did not read: herdr's fault or git's, by its code only; never a path, a branch or a folder. */
export type OwnerFault = { readonly reason: 'herdr' | 'git'; readonly code: string }

/** The owner of each branch by its repository, as a Queue row is one PR of one repository. */
export type QueueOwners = ReadonlyMap<RepositoryId, ReadonlyMap<string, QueueOwner>>

export type BranchOwners = {
  /**
   * For each branch of a linked worktree of the project's clones (`<chat root>/projects/<project>/<repo>`; never the
   * clone's own folder or a detached one), the first agent chat in the workspaces' order whose pane folder is that
   * worktree by real path. A branch with no such chat has no entry, nor has a clone that is not there.
   */
  read(project: ProjectSlug, repositories: readonly RepositoryId[]): Promise<Result<QueueOwners, OwnerFault>>
}
