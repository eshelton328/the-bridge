// A QA launch's steps (NCC-202, R15 to R18): check the PR again, fetch its head, put the detached worktree
// `<repo>-worktrees/qa/<issue>` at it, install with the npm token, then start a herdr session, the server and the web
// dev server, each as its own process group, and serve the web port on the tailnet. Every command is an argument
// list through the runner. When a step after the first start fails, the launch stops what it started.
import { join } from 'node:path'
import { checkPr, type GitHubRepository } from './prCheck.ts'
import { markOf, type ProcessMark, stopProcess } from './processes.ts'
import type { CommandRunner } from './runner.ts'

/** A process that a launch starts: the program and its arguments, and its environment, with placeholders. */
type LaunchStep = {
  readonly args: readonly [string, ...string[]]
  readonly env: Readonly<Record<string, string>>
}

/** One repository's `web` launch method from the facts `qa` part. */
export type LaunchMethod = {
  readonly repository: GitHubRepository
  readonly clone: string
  readonly worktrees: string
  readonly install: readonly [string, ...string[]]
  /** The real brain: each launch gets its own git clone of it, and no step may name this path. */
  readonly brain: string
  readonly server: LaunchStep
  readonly web: LaunchStep
}

export type LaunchDeps = {
  readonly runner: CommandRunner
  readonly env: { readonly PATH: string; readonly HOME: string }
  readonly ownerLogin: string
  /** The tailnet host of the served URL. */
  readonly host: string
  /** The folder of each launch's logs, database and herdr files. */
  readonly launchRoot: string
  readonly pathKind: (path: string) => 'dir' | 'none' | 'other'
  /** The real path of `path`, with each symlink resolved, or undefined when it cannot be read. */
  readonly realPath: (path: string) => string | undefined
  readonly makeDir: (path: string) => void
  /** Removes the folder tree `path`, which is in `launchRoot`; nothing when it is not there. */
  readonly removeDir: (path: string) => void
  readonly wait: (ms: number) => Promise<void>
}

export type Launched = {
  readonly issue: string
  readonly head: string
  readonly worktree: string
  readonly session: string
  readonly ports: { readonly web: number; readonly api: number }
  readonly marks: readonly ProcessMark[]
  readonly url: string
}

export type LaunchFault = 'launchLimit' | 'notOpen' | 'notOwner' | 'fork' | 'headMoved' | 'failed'

const maxLaunches = 2
const session = /^qa-[a-z]+-[0-9]+$/

/** The first free pair of ports: web 5190 to 5199 (R17) and its server 5290 to 5299, one slot each. */
export function pickPorts(running: readonly Launched[]): Launched['ports'] | undefined {
  for (let slot = 0; slot < 10; slot++) {
    const ports = { web: 5190 + slot, api: 5290 + slot }
    if (!running.some((l) => l.ports.web === ports.web || l.ports.api === ports.api)) return ports
  }
  return undefined
}

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(worktree|port|api_port|herdr_socket|launch_dir|brain_dir)\}/g, (_, key: string) => values[key] ?? '')

/** Launches `head` of `issue`'s PR, or gives why not. A fault before a start leaves nothing to stop. */
export async function launch(
  d: LaunchDeps,
  method: LaunchMethod,
  issue: string,
  head: string,
  running: readonly Launched[],
): Promise<{ ok: true; launched: Launched } | { ok: false; fault: LaunchFault }> {
  const ports = pickPorts(running)
  if (running.length >= maxLaunches || ports === undefined) return { ok: false, fault: 'launchLimit' }
  const pr = await checkPr(d.runner, d.env, method.repository, head, d.ownerLogin)
  if (!pr.ok) return { ok: false, fault: pr.refusal }
  const run = async (
    args: readonly [string, ...string[]],
    ms = 120_000,
    env: Record<string, string> = { ...d.env },
    cwd?: string,
  ) => {
    const [file, ...rest] = args
    return d.runner.run({ file, args: rest, env, ...(cwd === undefined ? {} : { cwd }) }, ms)
  }
  const ok = async (...args: [string, ...string[]]) => (await run(args)).code === 0
  if (!(await ok('git', '-C', method.clone, 'fetch', '--no-tags', 'origin', `pull/${String(pr.pr)}/head`))) {
    return { ok: false, fault: 'failed' }
  }
  // FETCH_HEAD is the fetch's own result only while one helper command runs at a time (the 4d queue).
  const fetched = await run(['git', '-C', method.clone, 'rev-parse', 'FETCH_HEAD'])
  if (fetched.code !== 0 || fetched.stdout.trim() !== head) return { ok: false, fault: 'headMoved' }
  const worktree = join(method.worktrees, 'qa', issue)
  const kind = d.pathKind(worktree)
  const placed =
    kind === 'dir'
      ? (await isWorktreeOf(d, method.clone, worktree)) &&
        (await ok('git', '-C', worktree, 'checkout', '--detach', '--force', head))
      : kind === 'none' && (await ok('git', '-C', method.clone, 'worktree', 'add', '--detach', worktree, head))
  if (!placed) return { ok: false, fault: 'failed' }
  // The token is read for the install and goes only into its environment (R16).
  const token = await run(['gh', 'auth', 'token'], 10_000)
  const NODE_AUTH_TOKEN = token.stdout.trim()
  if (token.code !== 0 || NODE_AUTH_TOKEN === '') return { ok: false, fault: 'failed' }
  const installed = await run(method.install, 900_000, { ...d.env, NODE_AUTH_TOKEN }, worktree)
  if (installed.code !== 0) return { ok: false, fault: 'failed' }
  const name = `qa-${issue.toLowerCase()}`
  if (!session.test(name)) return { ok: false, fault: 'failed' }
  const dir = join(d.launchRoot, issue)
  d.makeDir(dir)
  // The PR's own server code runs, so it gets a clone of the brain, never the real one (NCC-202).
  const brain = join(dir, 'brain')
  d.removeDir(brain)
  const copied =
    (await ok('git', 'clone', '--quiet', '--no-hardlinks', method.brain, brain)) &&
    (await ok('git', '-C', brain, 'remote', 'remove', 'origin'))
  if (!copied) {
    d.removeDir(brain)
    return { ok: false, fault: 'failed' }
  }
  const marks: ProcessMark[] = []
  const partial = { issue, head, worktree, session: name, ports, marks, url: '' }
  const fail = async (): Promise<{ ok: false; fault: LaunchFault }> => {
    await stopLaunch(d, partial, false)
    return { ok: false, fault: 'failed' }
  }
  const start = async (args: readonly [string, ...string[]], env: Record<string, string>, log: string) => {
    const [file, ...rest] = args
    const pid = await d.runner.start({ file, args: rest, env, cwd: worktree }, join(dir, log))
    const mark = pid === undefined ? undefined : await markOf(d.runner, pid)
    // A process with no mark could never be stopped by its start time, so its new group ends at once.
    if (pid !== undefined && mark === undefined) d.runner.signal(pid, 'SIGKILL')
    if (mark !== undefined) marks.push(mark)
    return mark !== undefined
  }
  if (!(await start(['herdr', '--session', name, 'server'], { ...d.env }, 'herdr.log'))) return fail()
  const socket = await herdrSocket(d, name)
  if (socket === undefined) return fail()
  const values = {
    worktree,
    port: String(ports.web),
    api_port: String(ports.api),
    herdr_socket: socket,
    launch_dir: dir,
    brain_dir: brain,
  }
  const steps: [LaunchStep, string][] = [
    [method.server, 'server.log'],
    [method.web, 'web.log'],
  ]
  for (const [step, log] of steps) {
    const [file, ...rest] = step.args
    const env = Object.fromEntries(Object.entries(step.env).map(([k, v]) => [k, fill(v, values)]))
    const args = [...Object.values(env), ...step.args.map((a) => fill(a, values))]
    // A value names the real brain when one of its parts is that path or a path in it.
    const parts = args.flatMap((a) => a.split(/[\s=:,;]/))
    if (parts.some((p) => p === method.brain || p.startsWith(`${method.brain}/`))) return fail()
    if (!(await start([fill(file, values), ...rest.map((a) => fill(a, values))], { ...d.env, ...env }, log)))
      return fail()
  }
  const web = String(ports.web)
  if (!(await ok('tailscale', 'serve', '--bg', `--https=${web}`, `http://127.0.0.1:${web}`))) return fail()
  return { ok: true, launched: { ...partial, marks: [...marks], url: `https://${d.host}:${web}` } }
}

/**
 * Whether the folder `worktree` is a worktree of `clone` by `git worktree list`, compared by real path: `git -C` in a
 * plain folder would search its parents and could change another repository.
 */
async function isWorktreeOf(d: LaunchDeps, clone: string, worktree: string): Promise<boolean> {
  const listed = await d.runner.run(
    { file: 'git', args: ['-C', clone, 'worktree', 'list', '--porcelain'], env: { ...d.env } },
    30_000,
  )
  const real = d.realPath(worktree)
  if (listed.code !== 0 || real === undefined) return false
  return listed.stdout
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .some((line) => d.realPath(line.slice('worktree '.length)) === real)
}

/** The socket of the herdr session `name` from `herdr session list`, tried for up to 10 s. */
async function herdrSocket(d: LaunchDeps, name: string): Promise<string | undefined> {
  for (let i = 0; i < 40; i++) {
    const listed = await d.runner.run({ file: 'herdr', args: ['session', 'list'], env: { ...d.env } }, 5000)
    const socket = listed.stdout
      .split('\n')
      .find((line) => line.startsWith(`${name} `))
      ?.trim()
      .split(/\s+/)
      .at(-1)
    if (listed.code === 0 && socket?.endsWith('.sock') === true) return socket
    await d.wait(250)
  }
  return undefined
}

/**
 * Stops a launch: its process groups by PID and start time, newest first, then its Serve entry when it was served,
 * then its herdr session, then the launch's brain clone. Each step runs also after a fault of an earlier one. A web port outside 5190 to 5199 gets no
 * `tailscale serve off`, and a session name that is not `qa-<issue>` no herdr stop.
 */
export async function stopLaunch(d: LaunchDeps, launched: Launched, served = true): Promise<void> {
  for (const mark of [...launched.marks].reverse()) await stopProcess(d.runner, mark, d.wait)
  const web = String(launched.ports.web)
  // A record with a port outside the pool never turns off another Serve entry (R17).
  const inPool = launched.ports.web >= 5190 && launched.ports.web <= 5199
  if (served && inPool)
    await d.runner.run({ file: 'tailscale', args: ['serve', `--https=${web}`, 'off'], env: { ...d.env } }, 30_000)
  // A record with another session name never stops a session that is not a QA session (R18).
  if (session.test(launched.session)) {
    await d.runner.run(
      { file: 'herdr', args: ['--session', launched.session, 'server', 'stop'], env: { ...d.env } },
      30_000,
    )
  }
  d.removeDir(join(d.launchRoot, launched.issue, 'brain'))
}
