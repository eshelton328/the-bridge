// The facts `qa` part (NCC-202): which repositories have a launch, from the JSON file that the facts name. Any chat can
// edit a brain file, so the file holds no command and no environment: only each repository's method and its GitHub
// owner. The commands, their environment and their 127.0.0.1 binds are fixed here, and the npm token reaches only
// the install, from the helper itself (R16, R17). Each placeholder is filled by the launch.
import { join } from 'node:path'
import { RepositoryId } from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import { z } from 'zod'
import type { LaunchMethod } from './launch.ts'

const QaFacts = z.strictObject({
  projectRoot: z.string().regex(/^\/[^{}]*$/),
  repositories: z.record(
    RepositoryId,
    z.discriminatedUnion('method', [
      z.strictObject({ method: z.literal('none') }),
      z.strictObject({ method: z.literal('web'), owner: z.string().regex(/^[A-Za-z0-9-]{1,39}$/) }),
    ]),
  ),
})

/** The helper's own values that the steps take: no placeholder can be in them (the CLI checks each). */
export type HelperValues = { readonly brainDir: string; readonly host: string; readonly ownerLogin: string }

/** The-bridge's `web` launch: its server and its Vite dev server, each on 127.0.0.1 only. */
function webMethod(name: string, owner: string, root: string, v: HelperValues): LaunchMethod {
  return {
    repository: { owner, name },
    clone: join(root, name),
    worktrees: join(root, `${name}-worktrees`),
    install: ['pnpm', 'install', '--frozen-lockfile'],
    brain: v.brainDir,
    server: {
      // The server listens on 127.0.0.1 only (main.ts), on the launch's own herdr session and brain clone, read-only.
      args: ['pnpm', '--filter', '@bridge/server', 'start'],
      env: {
        BRIDGE_PORT: '{api_port}',
        BRIDGE_MACHINE_ID: 'qa',
        BRIDGE_OWNER_LOGIN: v.ownerLogin,
        BRIDGE_HERDR_SOCKET: '{herdr_socket}',
        BRIDGE_BRAIN_DIR: '{brain_dir}',
        BRIDGE_BRAIN_READ_ONLY: '1',
        BRIDGE_DB_FILE: '{launch_dir}/bridge.db',
        BRIDGE_CLAUDE_PROJECTS: '{launch_dir}/claude-projects',
        BRIDGE_CHAT_ROOT: '{launch_dir}/chats',
        BRIDGE_LOG_DIR: '{launch_dir}/logs',
      },
    },
    web: {
      args: ['pnpm', '--dir', 'web', 'exec', 'vite', '--host', '127.0.0.1', '--port', '{port}', '--strictPort'],
      env: {
        BRIDGE_SERVER_URL: 'http://127.0.0.1:{api_port}',
        KEYBOARD_TRACE_DIR: '{launch_dir}/keyboard',
        __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: v.host,
      },
    },
  }
}

/** The launch method of each `web` repository in `text`; `badFacts` when the JSON fails the schema. */
export function methodsOf(text: string, values: HelperValues): Result<Map<string, LaunchMethod>, 'badFacts'> {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return err('badFacts')
  }
  const facts = QaFacts.safeParse(value)
  if (!facts.success) return err('badFacts')
  const methods = new Map<string, LaunchMethod>()
  for (const [name, repo] of Object.entries(facts.data.repositories)) {
    if (repo.method === 'web') methods.set(name, webMethod(name, repo.owner, facts.data.projectRoot, values))
  }
  return ok(methods)
}
