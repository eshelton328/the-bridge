// The helper's only way to run a program (NCC-202, R16, R18). A command is a file and an argument list, run with
// `shell: false`, so no value in it is ever read by a shell. Its environment is exactly `env`: nothing comes from
// the helper's own environment, so a token reaches only the command that is given it, and never an argument.
// Output is kept only for a command whose stdout the helper parses (gh, ps); a started process writes to its own
// log file. Tests pass `stubRunner` and never start a launch.
import { spawn } from 'node:child_process'
import { closeSync, openSync } from 'node:fs'

export type Command = {
  readonly file: string
  readonly args: readonly string[]
  readonly cwd?: string
  readonly env: Readonly<Record<string, string>>
}

/** A command's exit code (null when a signal or the time limit ended it) and its stdout, at most 1 MiB. */
type Ran = { readonly code: number | null; readonly stdout: string }

export type CommandRunner = {
  /** Runs `command` to its end, or ends its whole process group after `timeoutMs` and gives code null. */
  run(command: Command, timeoutMs: number): Promise<Ran>
  /** Starts `command` as the leader of a new process group, its output appended to `log`; undefined when no PID came. */
  start(command: Command, log: string): Promise<number | undefined>
  /** Sends `signal` to the process group that `pid` leads; false when no such group is left. */
  signal(pid: number, signal: 'SIGTERM' | 'SIGKILL'): boolean
}

const maxOutput = 1024 * 1024

/** Sends `signal` to the process group that `pid` leads; false when no such group is left. */
function killGroup(pid: number, signal: NodeJS.Signals): boolean {
  try {
    process.kill(-pid, signal)
    return true
  } catch {
    return false
  }
}

export const realRunner: CommandRunner = {
  run: (command, timeoutMs) =>
    new Promise((resolve) => {
      const child = spawn(command.file, [...command.args], {
        cwd: command.cwd,
        env: { ...command.env },
        shell: false,
        detached: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
      let stdout = ''
      let timedOut = false
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        if (stdout.length < maxOutput) stdout += chunk
      })
      // At the time limit the whole group ends with SIGKILL, so a command that ignores SIGTERM, or a worker that it
      // started, cannot outlive it; a command that ran out of time is a failure (null), whatever it exits with.
      const timer = setTimeout(() => {
        timedOut = true
        if (child.pid !== undefined) killGroup(child.pid, 'SIGKILL')
      }, timeoutMs)
      child.once('error', () => {
        clearTimeout(timer)
        resolve({ code: null, stdout: '' })
      })
      child.once('close', (code) => {
        clearTimeout(timer)
        resolve({ code: timedOut ? null : code, stdout: stdout.slice(0, maxOutput) })
      })
    }),
  start: (command, log) =>
    new Promise((resolve) => {
      const out = openSync(log, 'a', 0o600)
      const child = spawn(command.file, [...command.args], {
        cwd: command.cwd,
        env: { ...command.env },
        shell: false,
        detached: true,
        stdio: ['ignore', out, out],
      })
      closeSync(out)
      child.once('error', () => {
        resolve(undefined)
      })
      child.once('spawn', () => {
        child.unref()
        resolve(child.pid)
      })
    }),
  signal: killGroup,
}

type StubRunner = CommandRunner & {
  /** Each command run or started, in order. */
  readonly calls: Command[]
  /** Each signal sent, in order. */
  readonly signals: { pid: number; signal: 'SIGTERM' | 'SIGKILL' }[]
}

/**
 * A runner for tests: `answer` gives each command's result, and `started` the PID of each start. No program runs.
 */
export function stubRunner(
  answer: (command: Command) => Ran = () => ({ code: 0, stdout: '' }),
  started: (command: Command) => number | undefined = () => undefined,
): StubRunner {
  const calls: Command[] = []
  const signals: StubRunner['signals'] = []
  return {
    calls,
    signals,
    run: (command) => {
      calls.push(command)
      return Promise.resolve(answer(command))
    },
    start: (command) => {
      calls.push(command)
      return Promise.resolve(started(command))
    },
    signal: (pid, signal) => {
      signals.push({ pid, signal })
      return true
    },
  }
}
