import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MachineId, ProjectSlug, RepositoryId } from '@bridge/contract'
import { afterAll } from 'vitest'
import { memoryLogger } from '../logger.ts'
import { describeBranchOwners } from './branchOwnersContract.ts'
import { startFakeHerdrSocket } from './fakeHerdrSocket.ts'
import { createHerdrAgents } from './herdrAgents.ts'
import { createHerdrBranchOwners } from './herdrBranchOwners.ts'

const machine = MachineId.parse('test-mac')
const app = RepositoryId.parse('app')
const { log } = memoryLogger()
// The temporary folder is itself a symlink on macOS (/var to /private/var); the linked pane adds one of its own.
const root = mkdtempSync(join(tmpdir(), 'branch-owners-'))
const clone = join(root, 'projects', 'demo', 'app')
const trees = `${clone}-worktrees`
const lib = join(root, 'projects', 'demo', 'lib')
const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
const repo = (dir: string, branches: readonly string[]) => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, env, stdio: 'ignore' })
  mkdirSync(dir, { recursive: true })
  git('init', '-q', '-b', 'main')
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'start')
  for (const branch of branches) git('worktree', 'add', '-q', '-b', branch, join(`${dir}-worktrees`, branch))
  return git
}
repo(clone, ['one', 'shared', 'linked', 'free', 'twin'])('worktree', 'add', '-q', '--detach', join(trees, 'detached'))
repo(lib, ['twin'])
symlinkSync(join(trees, 'linked'), join(root, 'linked-pane'))
mkdirSync(join(root, 'projects', 'demo', 'broken'))
/** The chats: `shared late` in w2 (listed first by pane.list), each other one in w1. */
const panes = [
  { pane_id: 'w2:p1', terminal_id: 'term_4', workspace_id: 'w2', name: 'shared late', cwd: join(trees, 'shared') },
  { pane_id: 'w1:p1', terminal_id: 'term_1', workspace_id: 'w1', name: 'one', cwd: join(trees, 'one') },
  { pane_id: 'w1:p2', terminal_id: 'term_2', workspace_id: 'w1', name: 'shared first', cwd: join(trees, 'shared') },
  { pane_id: 'w1:p3', terminal_id: 'term_3', workspace_id: 'w1', name: 'linked', cwd: join(root, 'linked-pane') },
  { pane_id: 'w1:p4', terminal_id: 'term_5', workspace_id: 'w1', name: 'app twin', cwd: join(trees, 'twin') },
  { pane_id: 'w1:p5', terminal_id: 'term_6', workspace_id: 'w1', name: 'lib twin', cwd: `${lib}-worktrees/twin` },
  { pane_id: 'w1:p6', terminal_id: 'term_7', workspace_id: 'w1', name: 'in clone', cwd: clone },
  { pane_id: 'w1:p7', terminal_id: 'term_8', workspace_id: 'w1', name: 'detached', cwd: join(trees, 'detached') },
].map((p) => ({ ...p, agent_status: 'idle' }))
const results = {
  'workspace.list': { workspaces: ['w1', 'w2'].map((id, i) => ({ workspace_id: id, label: id, number: i + 1 })) },
  'agent.list': { agents: panes.map((p) => ({ ...p, agent: 'claude' })) },
  'pane.list': { panes },
}
const socket = await startFakeHerdrSocket(results)
afterAll(() => socket.close())

const ownersOn = (path: string) => {
  const agents = createHerdrAgents({ socket: path, machine, log, claudeProjects: root, home: root })
  return { agents, owners: createHerdrBranchOwners({ socket: path, machine, agents, chatRoot: root, env }) }
}

describeBranchOwners('herdr and git (fake socket, real git worktrees)', () => {
  const { agents, owners } = ownersOn(socket.path)
  return Promise.resolve({
    owners,
    agents,
    project: ProjectSlug.parse('demo'),
    repositories: [app, RepositoryId.parse('lib')],
    broken: RepositoryId.parse('broken'),
    owned: {
      one: [app, 'one', 'one'],
      shared: [app, 'shared', 'shared first'],
      linked: [app, 'linked', 'linked'],
      twin: [
        [app, 'twin', 'app twin'],
        [RepositoryId.parse('lib'), 'twin', 'lib twin'],
      ],
    },
    unowned: { repository: app, branches: ['free', 'main'], chats: ['in clone', 'detached'] },
    unreachable: ownersOn(`${socket.path}.none`).owners,
  })
})
