import { describe, expect, it } from 'vitest'
import { methodsOf } from './facts.ts'

const values = { brainDir: '/brain', host: 'qa.example.com', ownerLogin: 'owner' }
const factsWith = (repo: unknown) =>
  JSON.stringify({ projectRoot: '/p', repositories: { 'example-app': repo, docs: { method: 'none' } } })

describe('methodsOf', () => {
  it('gives the fixed web steps of each web repository, with its clone and worktree folder', () => {
    const read = methodsOf(factsWith({ method: 'web', owner: 'owner' }), values)
    if (!read.ok) throw new Error('the facts were refused')
    expect([...read.value.keys()]).toEqual(['example-app'])
    const method = read.value.get('example-app')
    expect(method?.repository).toEqual({ owner: 'owner', name: 'example-app' })
    expect([method?.clone, method?.worktrees]).toEqual(['/p/example-app', '/p/example-app-worktrees'])
    expect(method?.install).toEqual(['pnpm', 'install', '--frozen-lockfile'])
    expect(method?.brain).toBe('/brain')
    expect(method?.web.args).toEqual([
      'pnpm',
      '--dir',
      'web',
      'exec',
      'vite',
      '--host',
      '127.0.0.1',
      '--port',
      '{port}',
      '--strictPort',
    ])
    expect(method?.server.env).toMatchObject({
      BRIDGE_HERDR_SOCKET: '{herdr_socket}',
      BRIDGE_BRAIN_DIR: '{brain_dir}',
      BRIDGE_BRAIN_READ_ONLY: '1',
      BRIDGE_CHAT_ROOT: '{launch_dir}/chats',
    })
    expect(method?.web.env.BRIDGE_SERVER_URL).toBe('http://127.0.0.1:{api_port}')
    expect(JSON.stringify(method)).not.toContain('NODE_AUTH_TOKEN')
  })

  it.each([
    ['a command', { method: 'web', owner: 'owner', install: ['sh', '-c', 'x'] }],
    ['an environment', { method: 'web', owner: 'owner', env: { BRIDGE_HERDR_SOCKET: '/x.sock' } }],
    ['a step', { method: 'web', owner: 'owner', server: { args: ['pnpm', 'start'], env: {} } }],
    ['an unknown method', { method: 'native' }],
    ['a bad owner', { method: 'web', owner: 'a b' }],
  ])('takes no command or environment from the file: it refuses %s', (_, repo) => {
    expect(methodsOf(factsWith(repo), values)).toEqual({ ok: false, error: 'badFacts' })
  })

  it('refuses text that is not JSON, a relative or braced project root and a bad repository name', () => {
    expect(methodsOf('{', values).ok).toBe(false)
    expect(methodsOf(JSON.stringify({ projectRoot: 'p', repositories: {} }), values).ok).toBe(false)
    expect(methodsOf(JSON.stringify({ projectRoot: '/{port}', repositories: {} }), values).ok).toBe(false)
    expect(
      methodsOf(JSON.stringify({ projectRoot: '/p', repositories: { '../x': { method: 'none' } } }), values).ok,
    ).toBe(false)
  })
})
