// The helper's only way to run a program (NCC-202, R16, R18). A command is a file and an argument list, run with
// `shell: false`, so no value in it is ever read by a shell. Its environment is exactly `env`: nothing comes from
// the helper's own environment, so a token reaches only the command that is given it, and never an argument.
// Output is kept only for a command whose stdout the helper parses (gh, ps). Tests pass `stubRunner` and never
// start a launch. The start of a launch's long-running process, with its log file, comes with launch (NCC-202 4b).
import { spawn } from 'node:child_process'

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
  /** Sends `signal` to the process group that `pid` leads; false when no such group is left. */
  signal(pid: number, signal: 'SIGTERM' | 'SIGKILL'): boolean
}

const maxOutput = 1024 * 1024
/** How long a run waits for a command to exit after its group got SIGKILL. */
const killWaitMs = 1000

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
      let ended = false
      const timers: ReturnType<typeof setTimeout>[] = []
      const end = (code: number | null) => {
        if (ended) return
        ended = true
        for (const t of timers) clearTimeout(t)
        resolve({ code: timedOut ? null : code, stdout: stdout.slice(0, maxOutput) })
      }
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        if (stdout.length < maxOutput) stdout += chunk
      })
      // At the time limit the whole group ends with SIGKILL, so a command that ignores SIGTERM, or a worker that it
      // started, cannot outlive it; a command that ran out of time is a failure (null), whatever it exits with. A
      // worker that left the group can hold stdout open, so after the limit the command's exit ends the run, or at
      // the latest `killWaitMs` later, and never only the pipe's close.
      timers.push(
        setTimeout(() => {
          timedOut = true
          if (child.pid !== undefined) killGroup(child.pid, 'SIGKILL')
          timers.push(
            setTimeout(() => {
              end(null)
            }, killWaitMs),
          )
        }, timeoutMs),
      )
      child.once('exit', (code) => {
        if (timedOut) end(code)
      })
      child.once('error', () => {
        end(null)
      })
      child.once('close', (code) => {
        end(code)
      })
    }),
  signal: killGroup,
}

type StubRunner = CommandRunner & {
  /** Each command run, in order. */
  readonly calls: Command[]
  /** Each signal sent, in order. */
  readonly signals: { pid: number; signal: 'SIGTERM' | 'SIGKILL' }[]
}

/**
 * A runner for tests: `answer` gives each command's result. No program runs.
 */
export function stubRunner(answer: (command: Command) => Ran = () => ({ code: 0, stdout: '' })): StubRunner {
  const calls: Command[] = []
  const signals: StubRunner['signals'] = []
  return {
    calls,
    signals,
    run: (command) => {
      calls.push(command)
      return Promise.resolve(answer(command))
    },
    signal: (pid, signal) => {
      signals.push({ pid, signal })
      return true
    },
  }
}
