import { describe, expect, it } from 'vitest'
import { stopProcess, termWaitMs } from './processes.ts'
import { type Command, stubRunner } from './runner.ts'

const mark = { pid: 4242, started: 'Sun Nov 29 12:00:01 2026' }
const noWait = () => Promise.resolve()

/** A stub whose `ps` gives each start time of `starts` in turn (undefined: no such process). */
function psGives(...starts: (string | undefined)[]) {
  return stubRunner((command: Command) => {
    const started = starts.shift()
    return command.file === 'ps' && started !== undefined
      ? { code: 0, stdout: `${started}\n` }
      : { code: 1, stdout: '' }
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

  it('sends SIGTERM to the group, and SIGKILL only if the same process still runs after the wait', async () => {
    const waits: number[] = []
    const stays = psGives(mark.started, mark.started)
    expect(await stopProcess(stays, mark, (ms) => Promise.resolve(void waits.push(ms)))).toBe('stopped')
    expect(stays.signals).toEqual([
      { pid: 4242, signal: 'SIGTERM' },
      { pid: 4242, signal: 'SIGKILL' },
    ])
    expect(waits).toEqual([termWaitMs])
    const ends = psGives(mark.started, undefined)
    expect(await stopProcess(ends, mark, noWait)).toBe('stopped')
    expect(ends.signals).toEqual([{ pid: 4242, signal: 'SIGTERM' }])
    const reusedInWait = psGives(mark.started, 'Sun Nov 29 12:00:09 2026')
    await stopProcess(reusedInWait, mark, noWait)
    expect(reusedInWait.signals).toEqual([{ pid: 4242, signal: 'SIGTERM' }])
  })

  it('reads the start time with ps and an argument list only', async () => {
    const runner = psGives(undefined)
    await stopProcess(runner, mark, noWait)
    expect(runner.calls).toEqual([
      { file: 'ps', args: ['-o', 'lstart=', '-p', '4242'], env: { PATH: '/bin:/usr/bin', LC_ALL: 'C' } },
    ])
  })
})
