// The one contract suite of the BranchOwners port; the herdr adapter's
// test and the fake's run it.
import type { ProjectSlug, RepositoryId } from '@bridge/contract'
import { describe, expect, it } from 'vitest'
import type { AgentPort } from '../services/agentPort.ts'
import type { BranchOwners } from '../services/branchOwners.ts'

/** A branch of a repository, and the title of the chat that must own it. */
type Owned = readonly [repository: RepositoryId, branch: string, title: string]

export type BranchOwnersSetup = {
  readonly owners: BranchOwners
  /** The agents that the owners read, to find each expected chat's ID. */
  readonly agents: Pick<AgentPort, 'listWorkspaces'>
  readonly project: ProjectSlug
  /** The repositories to read, and one whose clone git cannot read. */
  readonly repositories: readonly RepositoryId[]
  readonly broken: RepositoryId
  /** `one` chat; `shared` two in two workspaces, the first listed; `linked` by a symlink; `twin` one name, two repos. */
  readonly owned: Readonly<Record<'one' | 'shared' | 'linked', Owned>> & { readonly twin: readonly Owned[] }
  /** Branches with no owner (no chat; the clone's own), and chats that own none (in the clone; detached). */
  readonly unowned: { readonly repository: RepositoryId; readonly branches: string[]; readonly chats: string[] }
  /** Owners whose herdr does not answer. */
  readonly unreachable: BranchOwners
}

export function describeBranchOwners(name: string, setup: () => Promise<BranchOwnersSetup>): void {
  describe(`BranchOwners contract: ${name}`, () => {
    const read = async () => {
      const s = await setup()
      const [owners, listed] = await Promise.all([s.owners.read(s.project, s.repositories), s.agents.listWorkspaces()])
      if (!owners.ok || !listed.ok) throw new Error('the reads failed')
      const chats = listed.value.flatMap((w) => w.chats)
      const id = (title: string) => chats.find((c) => c.title === title)?.id
      const titles = [...owners.value.values()].flatMap((m) => [...m.values()].map((o) => o.title))
      return { s, owners: owners.value, id, titles }
    }

    const cases = [
      [['one'], 'gives a branch the chat whose pane folder is its worktree'],
      [['shared'], "gives a branch with chats in two workspaces the first in the workspaces' order"],
      [['linked'], 'matches a pane folder that reaches the worktree through a symlink'],
      [['twin'], 'gives the same branch of two repositories the owner of each worktree'],
    ] as const
    for (const [[key], what] of cases)
      it(what, async () => {
        const { s, owners, id } = await read()
        for (const [repository, branch, title] of key === 'twin' ? s.owned.twin : [s.owned[key]])
          expect(owners.get(repository)?.get(branch)).toEqual({ chat: id(title), title })
      })

    it("gives no owner to a branch with no chat, the clone's own folder or a detached worktree", async () => {
      const { s, owners, titles } = await read()
      for (const branch of s.unowned.branches) expect(owners.get(s.unowned.repository)?.has(branch)).not.toBe(true)
      for (const title of s.unowned.chats) expect(titles).not.toContain(title)
    })

    it("fails with git's code when git fails in a clone, and herdr's when herdr does not answer", async () => {
      const s = await setup()
      const git = await s.owners.read(s.project, [...s.repositories, s.broken])
      expect(git.ok ? null : git.error.reason).toBe('git')
      const herdr = await s.unreachable.read(s.project, s.repositories)
      expect(herdr.ok ? null : herdr.error).toEqual({ reason: 'herdr', code: 'unreachable' })
    })
  })
}
