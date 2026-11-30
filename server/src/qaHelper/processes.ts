// A launch's processes are stopped by PID and start time only (R18, NCC-202). The helper keeps each process it
// starts as a mark: its PID and the start time that `ps` gave right after the start. A stop reads the start time
// again and signals the group only when it is the same, so a PID that another process took since is never killed.
import type { CommandRunner } from './runner.ts'

export type ProcessMark = { readonly pid: number; readonly started: string }

/** How long a group has after SIGTERM before SIGKILL. */
export const termWaitMs = 5000

const psEnv = { PATH: '/bin:/usr/bin', LC_ALL: 'C' }

/**
 * The start time of `pid` as `ps` gives it; `gone` only for an exit 1 with no output, which is how `ps -p` says
 * that no such process runs. Any other result (a time limit, another exit, a reply with no time) is `failed`, so a
 * fault of `ps` never reads as an ended process.
 */
export async function startedAt(runner: CommandRunner, pid: number): Promise<{ started: string } | 'gone' | 'failed'> {
  const ran = await runner.run({ file: 'ps', args: ['-o', 'lstart=', '-p', String(pid)], env: psEnv }, 5000)
  const started = ran.stdout.trim()
  if (ran.code === 1 && started === '') return 'gone'
  return ran.code === 0 && started !== '' ? { started } : 'failed'
}

/** The mark of a process that the helper just started. */
export async function markOf(runner: CommandRunner, pid: number): Promise<ProcessMark | undefined> {
  const started = await startedAt(runner, pid)
  return started === 'gone' || started === 'failed' ? undefined : { pid, started: started.started }
}

/** The processes of the group `pgid`, each with its start time; undefined when `ps` fails. */
async function groupOf(runner: CommandRunner, pgid: number): Promise<ProcessMark[] | undefined> {
  const ran = await runner.run({ file: 'ps', args: ['-A', '-o', 'pid=,pgid=,lstart='], env: psEnv }, 5000)
  if (ran.code !== 0) return undefined
  return ran.stdout.split('\n').flatMap((line) => {
    const [, pid, group, started] = /^\s*(\d+)\s+(\d+)\s+(\S.*?)\s*$/.exec(line) ?? []
    return pid !== undefined && started !== undefined && Number(group) === pgid ? [{ pid: Number(pid), started }] : []
  })
}

/**
 * Stops the group that `mark` leads: SIGTERM, then SIGKILL after `termWaitMs` if the leader or a process that was in
 * the group at the SIGTERM still runs with the same start time. A live member keeps the group ID from reuse, so the
 * SIGKILL reaches only this group. `gone` when the leader had already ended, `reused` when another process has the
 * PID now; neither sends a signal. `failed` when `ps` failed, so the caller keeps the record and can stop again.
 */
export async function stopProcess(
  runner: CommandRunner,
  mark: ProcessMark,
  wait: (ms: number) => Promise<void>,
): Promise<'stopped' | 'gone' | 'reused' | 'failed'> {
  const started = await startedAt(runner, mark.pid)
  if (started === 'gone' || started === 'failed') return started
  if (started.started !== mark.started) return 'reused'
  const group = await groupOf(runner, mark.pid)
  if (group === undefined) return 'failed'
  const members = [mark, ...group]
  runner.signal(mark.pid, 'SIGTERM')
  await wait(termWaitMs)
  const left = await groupOf(runner, mark.pid)
  if (left === undefined) return 'failed'
  if (left.some((p) => members.some((m) => m.pid === p.pid && m.started === p.started))) {
    runner.signal(mark.pid, 'SIGKILL')
  }
  return 'stopped'
}
