// The real BranchOwners adapter: `git worktree list` in each clone of the project and herdr's pane folders, matched
// by real path. git runs with an argument list, a time limit, the clone as its folder, no global or system config and
// only PATH, HOME and LANG. Paths and branches stay here.
import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { LocalIdPart, type MachineId, type PaneId, type QueueOwner, type RepositoryId } from '@bridge/contract'
import { err, ok } from '@bridge/shared'
import { z } from 'zod'
import type { AgentPort } from '../services/agentPort.ts'
import type { BranchOwners, OwnerFault } from '../services/branchOwners.ts'
import { herdrPaneId, portErrorOf } from './herdrAgents.ts'
import { herdrRequest } from './herdrSocket.ts'

type Options = {
  readonly socket: string
  readonly machine: MachineId
  readonly agents: Pick<AgentPort, 'listWorkspaces'>
  readonly chatRoot?: string | undefined
  readonly command?: string
  /** The server's environment; git gets only PATH, HOME and LANG of it. */
  readonly env: Readonly<Record<string, string | undefined>>
  readonly timeoutMs?: number
}

const PaneFolders = z.object({ panes: z.array(z.object({ terminal_id: LocalIdPart, cwd: z.string().nullish() })) })
const realOf = (path: string) => realpath(path).catch(() => null)
const run = promisify(execFile)
/** git's fault: `timeout`, else `git-<exit code or errno code>`. */
const gitFault = (e: unknown): OwnerFault => {
  const code = e instanceof Error && 'code' in e ? String(e.code) : 'unknown'
  return { reason: 'git', code: e instanceof Error && 'killed' in e && e.killed === true ? 'timeout' : `git-${code}` }
}

/** Each linked worktree with a branch (porcelain -z: NUL ends a field, two a record); the first record is the clone. */
function worktreesOf(out: string) {
  return out
    .split('\0\0')
    .slice(1)
    .flatMap((record) => {
      const fields = record.split('\0')
      const path = fields.find((f) => f.startsWith('worktree '))?.slice('worktree '.length)
      const branch = fields.find((f) => f.startsWith('branch refs/heads/'))?.slice('branch refs/heads/'.length)
      return path === undefined || branch === undefined ? [] : [{ path, branch }]
    })
}

export function createHerdrBranchOwners(options: Options): BranchOwners {
  const { socket, machine, agents, chatRoot, command = 'git', env, timeoutMs = 10_000 } = options
  const kept: Record<string, string> = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
  for (const [key, value] of Object.entries(env))
    if (value !== undefined && ['PATH', 'HOME', 'LANG'].includes(key)) kept[key] = value
  const listed = (clone: string) =>
    run(command, ['worktree', 'list', '--porcelain', '-z'], { cwd: clone, env: kept, timeout: timeoutMs }).then(
      (out) => ok(out.stdout),
      (e: unknown) => err(gitFault(e)),
    )

  return {
    async read(project, repositories) {
      const [spaces, panes] = await Promise.all([agents.listWorkspaces(), herdrRequest(socket, 'pane.list', {})])
      if (!spaces.ok) return err({ reason: 'herdr', code: spaces.error.reason })
      if (!panes.ok) return err({ reason: 'herdr', code: portErrorOf(panes.error).reason })
      const parsed = PaneFolders.safeParse(panes.value)
      if (!parsed.success) return err({ reason: 'herdr', code: 'badReply' })
      const folders = new Map<PaneId, string>()
      for (const pane of parsed.data.panes) {
        const real = pane.cwd == null ? null : await realOf(pane.cwd)
        if (real !== null) folders.set(herdrPaneId(machine, pane.terminal_id), real)
      }
      const branches = new Map<string, { readonly repository: RepositoryId; readonly branch: string }>()
      for (const repository of repositories) {
        const clone = chatRoot === undefined ? null : await realOf(join(chatRoot, 'projects', project, repository))
        if (clone === null) continue
        const out = await listed(clone)
        if (!out.ok) return out
        for (const tree of worktreesOf(out.value)) {
          const real = await realOf(tree.path)
          if (real !== null) branches.set(real, { repository, branch: tree.branch })
        }
      }
      const owners = new Map<RepositoryId, Map<string, QueueOwner>>()
      for (const chat of spaces.value.flatMap((w) => w.chats)) {
        const folder = chat.kind === 'shell' ? undefined : folders.get(chat.pane)
        const tree = folder === undefined ? undefined : branches.get(folder)
        if (tree === undefined) continue
        const own = owners.get(tree.repository) ?? new Map<string, QueueOwner>()
        if (!own.has(tree.branch))
          owners.set(tree.repository, own.set(tree.branch, { chat: chat.id, title: chat.title }))
      }
      return ok(owners)
    },
  }
}
