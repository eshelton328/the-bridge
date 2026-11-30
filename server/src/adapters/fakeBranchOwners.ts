// The fake BranchOwners adapter: the chats in each linked worktree's branch
// as a test sets them, or a git fault, joined with the agents' list order.
import type { ChatId, ProjectSlug, QueueOwner, RepositoryId } from '@bridge/contract'
import { err, ok } from '@bridge/shared'
import type { AgentPort } from '../services/agentPort.ts'
import type { BranchOwners } from '../services/branchOwners.ts'

export function createFakeBranchOwners(agents: Pick<AgentPort, 'listWorkspaces'>) {
  const clones = new Map<string, Map<string, readonly ChatId[]> | 'fault'>()
  const key = (project: ProjectSlug, repository: RepositoryId) => JSON.stringify([project, repository])
  const read: BranchOwners['read'] = async (project, repositories) => {
    const spaces = await agents.listWorkspaces()
    if (!spaces.ok) return err({ reason: 'herdr', code: spaces.error.reason })
    const listed = spaces.value.flatMap((w) => w.chats).filter((c) => c.kind !== 'shell')
    const found = new Map<RepositoryId, Map<string, QueueOwner>>()
    for (const repository of repositories) {
      const trees = clones.get(key(project, repository))
      if (trees === 'fault') return err({ reason: 'git', code: 'git-128' })
      for (const [branch, chats] of trees ?? []) {
        const first = listed.find((c) => chats.includes(c.id))
        const own = found.get(repository) ?? new Map<string, QueueOwner>()
        if (first !== undefined) found.set(repository, own.set(branch, { chat: first.id, title: first.title }))
      }
    }
    return ok(found)
  }
  return {
    read,
    setWorktree(project: ProjectSlug, repository: RepositoryId, branch: string, chats: readonly ChatId[]) {
      const trees = clones.get(key(project, repository))
      clones.set(key(project, repository), new Map(trees instanceof Map ? trees : []).set(branch, chats))
    },
    failGit(project: ProjectSlug, repository: RepositoryId) {
      clones.set(key(project, repository), 'fault')
    },
  }
}
