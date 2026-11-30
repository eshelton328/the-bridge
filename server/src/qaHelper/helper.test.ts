import { describe, expect, it } from 'vitest'
import type { LaunchDeps, Launched, LaunchMethod } from './launch.ts'
import { makeHelper } from './helper.ts'
import type { HelperCommand } from './protocol.ts'
import { stubRunner } from './runner.ts'

const head = 'a'.repeat(40)
const deps: LaunchDeps = {
  runner: stubRunner(),
  env: { PATH: '/usr/bin', HOME: '/home/owner' },
  ownerLogin: 'owner',
  host: 'qa.example.com',
  launchRoot: '/state/qa',
  pathKind: () => 'none',
  realPath: (p) => p,
  makeDir: () => undefined,
  removeDir: () => undefined,
  wait: () => Promise.resolve(),
}
const method: LaunchMethod = {
  repository: { owner: 'owner', name: 'example-app' },
  clone: '/p/a',
  worktrees: '/p/a-worktrees',
  install: ['pnpm', 'install'],
  brain: '/brain',
  server: { args: ['pnpm', 'start'], env: {} },
  web: { args: ['pnpm', 'dev'], env: {} },
}
const launchedOf = (issue: string, web: number): Launched => ({
  issue,
  head,
  worktree: `/w/${issue}`,
  session: `qa-${issue.toLowerCase()}`,
  ports: { web, api: web + 100 },
  marks: [],
  url: `https://qa.example.com:${String(web)}`,
})

/** A helper whose launch waits for `release` when `hold` is true, and that records each launch and stop. */
function helperWith(hold = false) {
  const log: string[] = []
  let release = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = () => {
      resolve()
      return undefined
    }
  })
  const helper = makeHelper(deps, new Map([['example-app', method]]), () => 0, {
    launch: async (_d, _m, issue, _h, running) => {
      log.push(`launch ${issue} beside ${String(running.length)}`)
      if (hold) await gate
      if (issue === 'NCC-8') throw new Error('the launch step broke')
      return issue === 'NCC-9'
        ? { ok: false, fault: 'fork' }
        : { ok: true, launched: launchedOf(issue, 5190 + running.length) }
    },
    stopLaunch: (_d, launched) => {
      log.push(`stop ${launched.issue}`)
      return Promise.resolve()
    },
  })
  return { helper, log, release }
}

const launchOf = (issue: string): Extract<HelperCommand, { kind: 'launch' }> => ({
  kind: 'launch',
  issue,
  repo: 'example-app',
  head,
})
const row = (issue: string, web: number) => ({
  issue,
  repo: 'example-app',
  state: 'running',
  url: `https://qa.example.com:${String(web)}`,
})

describe('makeHelper', () => {
  it('launches, lists, stops one and stops all', async () => {
    const { helper, log } = helperWith()
    await helper.handle(launchOf('NCC-1'))
    expect(await helper.handle(launchOf('NCC-2'))).toEqual({
      ok: true,
      launches: [row('NCC-1', 5190), row('NCC-2', 5191)],
    })
    expect(await helper.handle({ kind: 'stop', issue: 'NCC-1' })).toEqual({ ok: true, launches: [row('NCC-2', 5191)] })
    expect(await helper.handle({ kind: 'stopAll' })).toEqual({ ok: true, launches: [] })
    expect(log).toEqual(['launch NCC-1 beside 0', 'launch NCC-2 beside 1', 'stop NCC-1', 'stop NCC-2'])
  })

  it('gives the fault of a launch that failed, and keeps no entry for it', async () => {
    const { helper } = helperWith()
    expect(await helper.handle(launchOf('NCC-9'))).toEqual({ ok: false, fault: 'fork' })
    expect(await helper.handle({ kind: 'status' })).toEqual({ ok: true, launches: [] })
  })

  it('gives noMethod for a repository with no launch method, and notListed for an issue with no launch', async () => {
    const { helper, log } = helperWith()
    expect(await helper.handle({ ...launchOf('NCC-1'), repo: 'other-app' })).toEqual({ ok: false, fault: 'noMethod' })
    expect(await helper.handle({ kind: 'stop', issue: 'NCC-1' })).toEqual({ ok: false, fault: 'notListed' })
    expect(await helper.handle({ kind: 'touch', issue: 'NCC-1' })).toEqual({ ok: false, fault: 'notListed' })
    expect(log).toEqual([])
  })

  it('answers status during a launch, and refuses a second launch or a stop of it until it ends', async () => {
    const { helper, log, release } = helperWith(true)
    const first = helper.handle(launchOf('NCC-1'))
    await Promise.resolve()
    expect(await helper.handle({ kind: 'status' })).toEqual({
      ok: true,
      launches: [{ issue: 'NCC-1', repo: 'example-app', state: 'starting', url: null }],
    })
    expect(await helper.handle(launchOf('NCC-2'))).toEqual({ ok: false, fault: 'launching' })
    const stop = helper.handle({ kind: 'stop', issue: 'NCC-1' })
    release()
    expect(await first).toEqual({ ok: true, launches: [row('NCC-1', 5190)] })
    expect(await stop).toEqual({ ok: true, launches: [] })
    expect(log).toEqual(['launch NCC-1 beside 0', 'stop NCC-1'])
  })

  it('refuses a third launch before it lists one, and runs no launch step for it', async () => {
    const { helper, log } = helperWith()
    await helper.handle(launchOf('NCC-1'))
    await helper.handle(launchOf('NCC-2'))
    const third = helper.handle(launchOf('NCC-3'))
    await Promise.resolve()
    expect(await helper.handle({ kind: 'status' })).toEqual({
      ok: true,
      launches: [row('NCC-1', 5190), row('NCC-2', 5191)],
    })
    expect(await third).toEqual({ ok: false, fault: 'launchLimit' })
    expect(log).toHaveLength(2)
  })

  it('answers failed and keeps no entry when the launch step throws', async () => {
    const { helper } = helperWith()
    expect(await helper.handle(launchOf('NCC-8'))).toEqual({ ok: false, fault: 'failed' })
    expect(await helper.handle({ kind: 'status' })).toEqual({ ok: true, launches: [] })
    expect(await helper.handle(launchOf('NCC-1'))).toEqual({ ok: true, launches: [row('NCC-1', 5190)] })
  })

  it('stops the launches of the issues that clean names, and no other', async () => {
    const { helper, log } = helperWith()
    await helper.handle(launchOf('NCC-1'))
    await helper.handle(launchOf('NCC-2'))
    expect(await helper.handle({ kind: 'clean', issues: ['NCC-2', 'NCC-7'] })).toEqual({
      ok: true,
      launches: [row('NCC-1', 5190)],
    })
    expect(log.at(-1)).toBe('stop NCC-2')
  })
})
