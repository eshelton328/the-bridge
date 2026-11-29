// A launch's processes are stopped by PID and start time only (R18, NCC-202). The helper keeps each process it
// starts as a mark: its PID and the start time that `ps` gave right after the start. A stop reads the start time
// again and signals the group only when it is the same, so a PID that another process took since is never killed.
import type { CommandRunner } from './runner.ts'

export type ProcessMark = { readonly pid: number; readonly started: string }

/** How long a group has after SIGTERM before SIGKILL. */
export const termWaitMs = 5000

const psEnv = { PATH: '/bin:/usr/bin', LC_ALL: 'C' }

/** The start time of `pid` as `ps` gives it, or undefined when no such process runs. */
export async function startedAt(runner: CommandRunner, pid: number): Promise<string | undefined> {
  const ran = await runner.run({ file: 'ps', args: ['-o', 'lstart=', '-p', String(pid)], env: psEnv }, 5000)
  const started = ran.stdout.trim()
  return ran.code === 0 && started !== '' ? started : undefined
}

/** The mark of a process that the helper just started. */
export async function markOf(runner: CommandRunner, pid: number): Promise<ProcessMark | undefined> {
  const started = await startedAt(runner, pid)
  return started === undefined ? undefined : { pid, started }
}

const isSame = async (runner: CommandRunner, mark: ProcessMark) => (await startedAt(runner, mark.pid)) === mark.started

/**
 * Stops the group that `mark` leads: SIGTERM, then SIGKILL after `termWaitMs` if it still runs. `gone` when it
 * had already ended, `reused` when another process has the PID now; neither sends a signal.
 */
export async function stopProcess(
  runner: CommandRunner,
  mark: ProcessMark,
  wait: (ms: number) => Promise<void>,
): Promise<'stopped' | 'gone' | 'reused'> {
  const started = await startedAt(runner, mark.pid)
  if (started === undefined) return 'gone'
  if (started !== mark.started) return 'reused'
  runner.signal(mark.pid, 'SIGTERM')
  await wait(termWaitMs)
  if (await isSame(runner, mark)) runner.signal(mark.pid, 'SIGKILL')
  return 'stopped'
}
