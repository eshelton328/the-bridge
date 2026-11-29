import { describe, expect, it } from 'vitest'
import { stopProcess, termWaitMs } from './processes.ts'
import { type Command, stubRunner } from './runner.ts'

type Ran = { code: number | null; stdout: string }

const mark = { pid: 4242, started: 'Sun Nov 29 12:00:01 2026' }
const worker = { pid: 4250, started: 'Sun Nov 29 12:00:02 2026' }
const noWait = () => Promise.resolve()
const psEnv = { PATH: '/bin:/usr/bin', LC_ALL: 'C' }

/** The `ps -A` lines of `processes`, each in the group `pgid`. */
const listOf = (pgid: number, ...processes: { pid: number; started: string }[]) =>
  processes.map((p) => `  ${String(p.pid)}  ${String(pgid)} ${p.started}`).join('\n')

/**
 * A stub whose `ps -p` gives the leader's start time `leader` (undefined: no such process), and whose `ps -A` gives
 * each list of `groups` in turn.
 */
function psGives(leader: string | undefined | Ran, ...groups: (string | Ran)[]) {
  return stubRunner((command: Command) => {
    if (command.args[0] === '-A') {
      const group = groups.shift() ?? ''
      return typeof group === 'string' ? { code: 0, stdout: `${group}\n` } : group
    }
    if (leader === undefined) return { code: 1, stdout: '' }
    return typeof leader === 'string' ? { code: 0, stdout: `${leader}\n` } : leader
  })
}

describe('stopProcess', () => {
  it('never signals a PID that another process took since', async () => {
    const runner = psGives('Sun Nov 29 14:30:00 2026')
    expect(await stopProcess(runner, mark, noWait)).toBe('reused')
    expect(runner.signals).toEqual([])
  })

  it('sends nothing when the process has ended', async () => {
    const runner = psGives(undefined)
    expect(await stopProcess(runner, mark, noWait)).toBe('gone')
    expect(runner.signals).toEqual([])
  })

  it.each([
    ['a time limit', { code: null, stdout: '' }],
    ['another exit', { code: 2, stdout: 'ps: illegal option' }],
    ['an exit 1 with output', { code: 1, stdout: 'ps: error' }],
    ['a reply with no time', { code: 0, stdout: '\n' }],
  ])('gives failed, never gone, for a ps fault: %s', async (_, ran) => {
    const runner = psGives(ran)
    expect(await stopProcess(runner, mark, noWait)).toBe('failed')
    expect(runner.signals).toEqual([])
  })

  it('gives failed when ps fails after the SIGTERM', async () => {
    const runner = psGives(mark.started, listOf(4242, mark), { code: null, stdout: '' })
    expect(await stopProcess(runner, mark, noWait)).toBe('failed')
    expect(runner.signals).toEqual([{ pid: 4242, signal: 'SIGTERM' }])
  })

  it('sends SIGTERM to the group, and SIGKILL after the wait while the leader still runs', async () => {
    const waits: number[] = []
    const stays = psGives(mark.started, listOf(4242, mark, worker), listOf(4242, mark))
    expect(await stopProcess(stays, mark, (ms) => Promise.resolve(void waits.push(ms)))).toBe('stopped')
    expect(stays.signals).toEqual([
      { pid: 4242, signal: 'SIGTERM' },
      { pid: 4242, signal: 'SIGKILL' },
    ])
    expect(waits).toEqual([termWaitMs])
  })

  it('sends SIGKILL to the group when the leader ended on SIGTERM but a worker of the group still runs', async () => {
    const runner = psGives(mark.started, listOf(4242, mark, worker), listOf(4242, worker))
    expect(await stopProcess(runner, mark, noWait)).toBe('stopped')
    expect(runner.signals).toEqual([
      { pid: 4242, signal: 'SIGTERM' },
      { pid: 4242, signal: 'SIGKILL' },
    ])
  })

  it('sends no SIGKILL when the group ended, or when only new processes have its ID', async () => {
    const ends = psGives(mark.started, listOf(4242, mark, worker), '')
    expect(await stopProcess(ends, mark, noWait)).toBe('stopped')
    expect(ends.signals).toEqual([{ pid: 4242, signal: 'SIGTERM' }])
    const reused = psGives(
      mark.started,
      listOf(4242, mark),
      listOf(4242, { pid: 4242, started: 'Sun Nov 29 12:00:09 2026' }),
    )
    await stopProcess(reused, mark, noWait)
    expect(reused.signals).toEqual([{ pid: 4242, signal: 'SIGTERM' }])
  })

  it('reads the start times with ps and an argument list only', async () => {
    const runner = psGives(mark.started)
    await stopProcess(runner, mark, noWait)
    expect(runner.calls).toEqual([
      { file: 'ps', args: ['-o', 'lstart=', '-p', '4242'], env: psEnv },
      { file: 'ps', args: ['-A', '-o', 'pid=,pgid=,lstart='], env: psEnv },
      { file: 'ps', args: ['-A', '-o', 'pid=,pgid=,lstart='], env: psEnv },
    ])
  })
})
