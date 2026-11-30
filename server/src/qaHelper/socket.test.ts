import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createConnection, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { HelperAnswer, HelperCommand } from './protocol.ts'

type HelperLaunchRow = Extract<HelperAnswer, { ok: true }>['launches'][number]
import { HelperStartError, serveHelper } from './socket.ts'

const servers: Server[] = []
afterEach(() => {
  for (const server of servers.splice(0)) server.close()
})

/** A new 0700 folder for the helper. */
function folder(): string {
  const dir = join(mkdtempSync(join(tmpdir(), 'qa-h-')), 'h')
  mkdirSync(dir, { mode: 0o700 })
  return dir
}

/** Starts the helper in `dir`, with a handler that records each command and answers no launches. */
async function start(dir: string) {
  const got: HelperCommand[] = []
  const server = await serveHelper(dir, (command) => {
    got.push(command)
    return Promise.resolve({ ok: true, launches: [] })
  })
  servers.push(server)
  return got
}

/** Sends `text` to the helper of `dir` and gives all that it answers. */
const send = (dir: string, text: string) =>
  new Promise<string>((resolve, reject) => {
    let answer = ''
    const client = createConnection(join(dir, 'helper.sock'), () => {
      client.write(text)
    })
    client.setEncoding('utf8')
    client.on('data', (chunk: string) => {
      answer += chunk
    })
    client.on('end', () => {
      resolve(answer)
    })
    client.on('error', reject)
  })

/** Each start that the helper refuses: what changes in a good folder, which path to start in, and the reason. */
const refusals: [string, (dir: string) => string, HelperStartError['reason']][] = [
  [
    'a folder that is not 0700',
    (dir) => {
      chmodSync(dir, 0o755)
      return dir
    },
    'folder',
  ],
  [
    'a symlink to a 0700 folder',
    (dir) => {
      symlinkSync(dir, `${dir}-link`)
      return `${dir}-link`
    },
    'folder',
  ],
  [
    'a socket path that is a file',
    (dir) => {
      writeFileSync(join(dir, 'helper.sock'), 'x')
      return dir
    },
    'socketPath',
  ],
]

const refused = '{"ok":false,"fault":"refused"}\n'

describe('serveHelper', () => {
  it('writes a new 0600 secret, listens on a 0600 socket, and runs a command with the secret', async () => {
    const dir = folder()
    const got = await start(dir)
    expect(lstatSync(join(dir, 'secret')).mode & 0o777).toBe(0o600)
    expect(lstatSync(join(dir, 'helper.sock')).mode & 0o777).toBe(0o600)
    const secret = readFileSync(join(dir, 'secret'), 'utf8')
    expect(secret).toMatch(/^[0-9a-f]{64}$/)
    const answer = await send(dir, `${secret}\nstatus\n`)
    expect(answer).toBe('{"ok":true,"launches":[]}\n')
    expect(answer).not.toContain(secret)
    expect(got).toEqual([{ kind: 'status' }])
  })

  it('gives refused and runs nothing for no secret, a wrong or short secret, or a bad line', async () => {
    const dir = folder()
    const got = await start(dir)
    const secret = readFileSync(join(dir, 'secret'), 'utf8')
    const wrong = `${secret.slice(0, -1)}${secret.endsWith('0') ? '1' : '0'}`
    for (const text of [
      'status\n\n',
      `${wrong}\nstatus\n`,
      `${secret.slice(1)}\nstatus\n`,
      `${secret}\nstatus now\n`,
    ]) {
      expect(await send(dir, text)).toBe(refused)
    }
    expect(await send(dir, `${secret}\n${'x'.repeat(5000)}`)).toBe(refused)
    expect(got).toEqual([])
  })

  it('keeps the connection of a command that runs longer than the line wait, and ends a silent one', async () => {
    const dir = folder()
    const server = await serveHelper(
      dir,
      () =>
        new Promise((resolve) =>
          setTimeout(() => {
            resolve({ ok: true, launches: [] })
          }, 300),
        ),
      50,
    )
    servers.push(server)
    const secret = readFileSync(join(dir, 'secret'), 'utf8')
    expect(await send(dir, `${secret}\nstatus\n`)).toBe('{"ok":true,"launches":[]}\n')
    expect(await send(dir, '')).toBe('')
  })

  it('answers failed when the handler throws or gives an answer that the protocol rejects', async () => {
    const launch: HelperLaunchRow = { issue: 'NCC-1', repo: 'example-app', state: 'running', url: null }
    const handles: (() => Promise<HelperAnswer>)[] = [
      () => Promise.reject(new Error('broke')),
      () => Promise.resolve({ ok: true, launches: [launch, launch, launch] }),
    ]
    for (const handle of handles) {
      const dir = folder()
      servers.push(await serveHelper(dir, handle))
      const secret = readFileSync(join(dir, 'secret'), 'utf8')
      expect(await send(dir, `${secret}\nstatus\n`)).toBe('{"ok":false,"fault":"failed"}\n')
    }
  })

  it('writes a new secret at each start', async () => {
    const dir = folder()
    servers.push(await serveHelper(dir, () => Promise.resolve({ ok: true, launches: [] })))
    const first = readFileSync(join(dir, 'secret'), 'utf8')
    for (const server of servers.splice(0)) server.close()
    await start(dir)
    expect(readFileSync(join(dir, 'secret'), 'utf8')).not.toBe(first)
  })

  it.each(refusals)('refuses to start in %s', async (_, change, reason) => {
    const at = change(folder())
    await expect(serveHelper(at, () => Promise.resolve({ ok: true, launches: [] }))).rejects.toEqual(
      new HelperStartError(reason),
    )
  })
})
