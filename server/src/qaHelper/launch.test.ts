import { describe, expect, it } from 'vitest'
import { type Launched, type LaunchMethod, launch, pickPorts, stopLaunch } from './launch.ts'
import { type Command, stubRunner } from './runner.ts'

const head = 'a'.repeat(40)
const env = { PATH: '/usr/bin', HOME: '/home/owner' }
const method: LaunchMethod = {
  repository: { owner: 'owner', name: 'example-app' },
  clone: '/p/example-app',
  worktrees: '/p/example-app-worktrees',
  install: ['pnpm', 'install', '--frozen-lockfile'],
  brain: '/brain',
  server: {
    args: ['pnpm', 'start', '--port', '{api_port}'],
    env: { HERDR: '{herdr_socket}', DB: '{launch_dir}/db', BRAIN: '{brain_dir}' },
  },
  web: { args: ['pnpm', 'dev', '--port', '{port}'], env: { API: 'http://127.0.0.1:{api_port}', DIR: '{worktree}' } },
}
const repo = { full_name: 'owner/example-app' }
const pull = { number: 7, state: 'open', user: { login: 'owner' }, head: { sha: head, repo }, base: { repo } }
const pulls = JSON.stringify([pull])

/** A stub where every step works, except the command for which `fail` is true. */
function world(
  fail: (c: Command) => boolean = () => false,
  kind: 'dir' | 'none' | 'other' = 'none',
  fetched = head,
  listed = '/p/example-app-worktrees/qa/NCC-12',
  noMark = false,
) {
  let pid = 100
  const runner = stubRunner(
    (c) => {
      if (fail(c)) return { code: 1, stdout: '' }
      const key = `${c.file} ${c.args.slice(0, 2).join(' ')}`
      if (key === 'gh api -X') return { code: 0, stdout: pulls }
      if (key === 'gh auth token') return { code: 0, stdout: 'tok-secret\n' }
      if (c.args.includes('FETCH_HEAD')) return { code: 0, stdout: `${fetched}\n` }
      if (key === 'herdr session list') return { code: 0, stdout: 'qa-ncc-12  running  /h/qa.sock\n' }
      if (c.args.includes('--porcelain'))
        return { code: 0, stdout: `worktree /p/example-app\nHEAD ${head}\n\nworktree ${listed}\n` }
      if (c.file === 'ps' && c.args[0] === '-o')
        return noMark ? { code: 1, stdout: '' } : { code: 0, stdout: 'Sun Nov 29 12:00:00 2026\n' }
      return { code: 0, stdout: '' }
    },
    (c) => (fail(c) ? undefined : ++pid),
  )
  const dirs: string[] = []
  const removed: string[] = []
  const d = {
    runner,
    env,
    ownerLogin: 'owner',
    host: 'qa.example.com',
    launchRoot: '/state/qa',
    pathKind: () => kind,
    realPath: (p: string) => p.replace('/link/', '/p/'),
    makeDir: (p: string) => void dirs.push(p),
    removeDir: (p: string) => void removed.push(p),
    wait: () => Promise.resolve(),
  }
  const line = (c: Command) => [c.file, ...c.args].join(' ')
  return { d, runner, dirs, removed, lines: () => runner.calls.filter((c) => c.file !== 'ps').map(line) }
}

const stopped = { issue: 'NCC-1', head, worktree: '/w', session: 'qa-ncc-1', marks: [], url: '' }
const running = (web: number, api: number): Launched => ({ ...stopped, ports: { web, api } })

describe('pickPorts', () => {
  it('gives the first slot whose web and server ports are both free', () => {
    expect(pickPorts([])).toEqual({ web: 5190, api: 5290 })
    expect(pickPorts([running(5190, 5290), running(5192, 5291)])).toEqual({ web: 5193, api: 5293 })
  })
})

describe('launch', () => {
  it('runs each step in order, with the token only in the install environment', async () => {
    const w = world()
    const result = await launch(w.d, method, 'NCC-12', head, [])
    expect(w.lines()).toEqual([
      `gh api -X GET repos/owner/example-app/commits/${head}/pulls`,
      'git -C /p/example-app fetch --no-tags origin pull/7/head',
      'git -C /p/example-app rev-parse FETCH_HEAD',
      `git -C /p/example-app worktree add --detach /p/example-app-worktrees/qa/NCC-12 ${head}`,
      'gh auth token',
      'pnpm install --frozen-lockfile',
      'git clone --quiet --no-hardlinks /brain /state/qa/NCC-12/brain',
      'git -C /state/qa/NCC-12/brain remote remove origin',
      'herdr --session qa-ncc-12 server',
      'herdr session list',
      'pnpm start --port 5290',
      'pnpm dev --port 5190',
      'tailscale serve --bg --https=5190 http://127.0.0.1:5190',
    ])
    const withToken = w.runner.calls.filter((c) => JSON.stringify(c).includes('tok-secret'))
    expect(withToken).toEqual([
      {
        file: 'pnpm',
        args: ['install', '--frozen-lockfile'],
        env: { ...env, NODE_AUTH_TOKEN: 'tok-secret' },
        cwd: '/p/example-app-worktrees/qa/NCC-12',
      },
    ])
    expect(w.runner.calls.find((c) => c.args[0] === 'start')?.env).toEqual({
      ...env,
      HERDR: '/h/qa.sock',
      DB: '/state/qa/NCC-12/db',
      BRAIN: '/state/qa/NCC-12/brain',
    })
    expect(w.runner.calls.find((c) => c.args[0] === 'dev')?.env).toEqual({
      ...env,
      API: 'http://127.0.0.1:5290',
      DIR: '/p/example-app-worktrees/qa/NCC-12',
    })
    expect(w.dirs).toEqual(['/state/qa/NCC-12'])
    expect(w.removed).toEqual(['/state/qa/NCC-12/brain'])
    expect(result).toEqual({
      ok: true,
      launched: {
        issue: 'NCC-12',
        head,
        worktree: '/p/example-app-worktrees/qa/NCC-12',
        session: 'qa-ncc-12',
        ports: { web: 5190, api: 5290 },
        url: 'https://qa.example.com:5190',
        marks: [101, 102, 103].map((pid) => ({ pid, started: 'Sun Nov 29 12:00:00 2026' })),
      },
    })
    expect(JSON.stringify(result)).not.toContain('tok-secret')
  })

  it('refuses a folder that is not a worktree of the clone, and checks out nothing', async () => {
    const plain = world(undefined, 'dir', head, '/p/example-app-worktrees/qa/NCC-99')
    expect(await launch(plain.d, method, 'NCC-12', head, [])).toEqual({ ok: false, fault: 'failed' })
    expect(plain.lines().some((l) => l.includes('checkout') || l.startsWith('pnpm'))).toBe(false)
    const linked = world(undefined, 'dir', head, '/link/example-app-worktrees/qa/NCC-12')
    expect((await launch(linked.d, method, 'NCC-12', head, [])).ok).toBe(true)
  })

  it('ends a started process that has no mark at once, and stops nothing else', async () => {
    const w = world(undefined, 'none', head, undefined, true)
    expect(await launch(w.d, method, 'NCC-12', head, [])).toEqual({ ok: false, fault: 'failed' })
    expect(w.runner.signals).toEqual([{ pid: 101, signal: 'SIGKILL' }])
    expect(w.lines().some((l) => l.startsWith('pnpm start'))).toBe(false)
  })

  it('moves a worktree that is there, and refuses a path that is not a folder', async () => {
    const there = world(undefined, 'dir')
    await launch(there.d, method, 'NCC-12', head, [])
    expect(there.lines()).toContain(`git -C /p/example-app-worktrees/qa/NCC-12 checkout --detach --force ${head}`)
    const other = world(undefined, 'other')
    expect(await launch(other.d, method, 'NCC-12', head, [])).toEqual({ ok: false, fault: 'failed' })
    expect(other.lines().some((l) => l.includes('worktree') || l.startsWith('pnpm'))).toBe(false)
  })

  it.each([
    ['two launches run', [running(5190, 5290), running(5191, 5291)], () => false, 'launchLimit', 0],
    ['the PR check refuses', [], (c: Command) => c.args[0] === 'api', 'failed', 1],
    ['the fetch fails', [], (c: Command) => c.args.includes('fetch'), 'failed', 2],
    ['the install fails', [], (c: Command) => c.args[0] === 'install', 'failed', 6],
  ])('starts nothing when %s', async (_, run, fail, fault, calls) => {
    const w = world(fail)
    expect(await launch(w.d, method, 'NCC-12', head, run)).toEqual({ ok: false, fault })
    expect(w.lines()).toHaveLength(calls)
    expect(w.runner.signals).toEqual([])
  })

  it('gives no step the real brain path, and starts nothing when the brain clone fails', async () => {
    const real = world()
    const named = { ...method, web: { ...method.web, env: { BRIDGE_BRAIN_DIR: '/brain' } } }
    expect(await launch(real.d, named, 'NCC-12', head, [])).toEqual({ ok: false, fault: 'failed' })
    expect(real.lines().some((l) => l.startsWith('pnpm dev'))).toBe(false)
    expect(real.removed.at(-1)).toBe('/state/qa/NCC-12/brain')
    const cloned = world((c) => c.args[0] === 'clone')
    expect(await launch(cloned.d, method, 'NCC-12', head, [])).toEqual({ ok: false, fault: 'failed' })
    expect(cloned.lines().some((l) => l.startsWith('herdr'))).toBe(false)
    expect(cloned.removed).toEqual(['/state/qa/NCC-12/brain', '/state/qa/NCC-12/brain'])
  })

  it('refuses a fetched head that is not the asked one', async () => {
    const w = world(undefined, 'none', 'b'.repeat(40))
    expect(await launch(w.d, method, 'NCC-12', head, [])).toEqual({ ok: false, fault: 'headMoved' })
    expect(w.lines().some((l) => l.includes('worktree'))).toBe(false)
  })

  it('stops what it started when a later step fails, with no Serve entry to remove', async () => {
    const w = world((c) => c.file === 'tailscale')
    expect(await launch(w.d, method, 'NCC-12', head, [])).toEqual({ ok: false, fault: 'failed' })
    expect(w.runner.signals.map((s) => s.pid)).toEqual([103, 102, 101])
    expect(w.lines().slice(-1)).toEqual(['herdr --session qa-ncc-12 server stop'])
    expect(w.lines().some((l) => l.endsWith('off'))).toBe(false)
  })
})

describe('stopLaunch', () => {
  it('stops the groups newest first, then its Serve entry, its herdr session and its brain clone', async () => {
    const w = world()
    const marks = [101, 102].map((pid) => ({ pid, started: 'Sun Nov 29 12:00:00 2026' }))
    await stopLaunch(w.d, { ...running(5191, 5291), marks })
    expect(w.runner.signals.filter((s) => s.signal === 'SIGTERM').map((s) => s.pid)).toEqual([102, 101])
    expect(w.lines()).toEqual(['tailscale serve --https=5191 off', 'herdr --session qa-ncc-1 server stop'])
    expect(w.removed).toEqual(['/state/qa/NCC-1/brain'])
  })

  it('stops no herdr session whose name is not a QA session', async () => {
    const w = world()
    await stopLaunch(w.d, { ...running(5191, 5291), session: 'default' })
    expect(w.lines()).toEqual(['tailscale serve --https=5191 off'])
  })

  it('turns off no Serve entry for a web port outside 5190 to 5199', async () => {
    const w = world()
    await stopLaunch(w.d, running(5180, 5291))
    expect(w.lines()).toEqual(['herdr --session qa-ncc-1 server stop'])
  })
})
