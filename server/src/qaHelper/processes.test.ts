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

const term = { pid: 4242, signal: 'SIGTERM' }
const kill = { pid: 4242, signal: 'SIGKILL' }

describe('stopProcess', () => {
  it.each([
    ['a PID that another process took since', 'Sun Nov 29 14:30:00 2026', 'reused'],
    ['an ended process', undefined, 'gone'],
    ['a ps time limit', { code: null, stdout: '' }, 'failed'],
    ['another ps exit', { code: 2, stdout: 'ps: illegal option' }, 'failed'],
    ['a ps exit 1 with output', { code: 1, stdout: 'ps: error' }, 'failed'],
    ['a ps reply with no time', { code: 0, stdout: '\n' }, 'failed'],
    ['a fault of the group read before the SIGTERM', mark.started, 'failed', { code: null, stdout: '' }],
  ])('sends no signal for %s', async (_, leader, result, group: string | Ran = '') => {
    const runner = psGives(leader, group)
    expect(await stopProcess(runner, mark, noWait)).toBe(result)
    expect(runner.signals).toEqual([])
  })

  it.each([
    ['the leader still runs', listOf(4242, mark), 'stopped', [term, kill]],
    ['the leader ended but a worker of the group still runs', listOf(4242, worker), 'stopped', [term, kill]],
    ['the group ended', '', 'stopped', [term]],
    [
      'only a new process has the group ID',
      listOf(4242, { pid: 4242, started: 'Sun Nov 29 12:00:09 2026' }),
      'stopped',
      [term],
    ],
    ['ps fails after the SIGTERM', { code: null, stdout: '' }, 'failed', [term]],
  ])('after SIGTERM and the wait, when %s', async (_, after, result, signals) => {
    const waits: number[] = []
    const runner = psGives(mark.started, listOf(4242, mark, worker), after)
    expect(await stopProcess(runner, mark, (ms) => Promise.resolve(void waits.push(ms)))).toBe(result)
    expect(runner.signals).toEqual(signals)
    expect(waits).toEqual([termWaitMs])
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
