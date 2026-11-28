import { ChatId, MachineId, ProjectSlug, RepositoryId, WorkspaceId } from '@bridge/contract'
import { describeBranchOwners } from './branchOwnersContract.ts'
import { createFakeAgents } from './fakeAgents.ts'
import { createFakeBranchOwners } from './fakeBranchOwners.ts'

const machine = MachineId.parse('test-mac')
const project = ProjectSlug.parse('demo')
const repository = RepositoryId.parse('app')
const other = RepositoryId.parse('lib')
const broken = RepositoryId.parse('broken')
const omni = WorkspaceId.parse('test-mac/omni')

describeBranchOwners('fake', async () => {
  const agents = createFakeAgents(machine)
  const late = await agents.startChat({ kind: 'claude', name: 'late', place: { in: 'tab', workspace: omni } })
  const lateChat = late.ok && typeof late.value === 'object' ? late.value.chat : undefined
  if (lateChat === undefined) throw new Error('no late chat')
  const owners = createFakeBranchOwners(agents)
  const themes = ChatId.parse('test-mac/bridge-themes')
  const drift = ChatId.parse('test-mac/drift-check')
  owners.setWorktree(project, repository, 'one', [drift])
  owners.setWorktree(project, repository, 'shared', [lateChat, themes])
  owners.setWorktree(project, repository, 'linked', [themes])
  owners.setWorktree(project, repository, 'free', [])
  owners.setWorktree(project, repository, 'twin', [drift])
  owners.setWorktree(project, other, 'twin', [themes])
  owners.failGit(project, broken)
  return {
    owners,
    agents,
    project,
    repositories: [repository, other],
    broken,
    owned: {
      one: [repository, 'one', 'drift check'],
      shared: [repository, 'shared', 'bridge themes'],
      linked: [repository, 'linked', 'bridge themes'],
      twin: [
        [repository, 'twin', 'drift check'],
        [other, 'twin', 'bridge themes'],
      ],
    },
    unowned: { repository, branches: ['free', 'main'], chats: ['brain git'] },
    unreachable: createFakeBranchOwners(createFakeAgents(machine, { error: { reason: 'unreachable', message: 'no' } })),
  }
})
