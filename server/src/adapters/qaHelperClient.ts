// Client for the QA launch helper daemon's Unix socket (f-008 increment three, NCC-202).
// Connects to `<dir>/helper.sock`, authenticates with the 0600 `<dir>/secret` file on line 1,
// sends one strict protocol command on line 2, and parses the single JSON answer line.
import { lstat, readFile } from 'node:fs/promises'
import { createConnection } from 'node:net'
import { join } from 'node:path'
import { type QaIssueId, type RepositoryId, tailnetSuffix } from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import { type HelperAnswer, readAnswer } from '../qaHelper/protocol.ts'

export type QaLaunchEntry = Extract<HelperAnswer, { ok: true }>['launches'][number]

export type QaHelperFault =
  | { readonly reason: 'notReady'; readonly state: 'launchLimit' | 'launching' | 'noMethod' }
  | { readonly reason: 'unavailable'; readonly code: string }
  | { readonly reason: 'failed'; readonly code: string }

export type QaHelperPort = {
  status(): Promise<Result<readonly QaLaunchEntry[], QaHelperFault>>
  launch(issue: QaIssueId, repo: RepositoryId, head: string): Promise<Result<readonly QaLaunchEntry[], QaHelperFault>>
  stop(issue: QaIssueId): Promise<Result<readonly QaLaunchEntry[], QaHelperFault>>
  stopAll(): Promise<Result<readonly QaLaunchEntry[], QaHelperFault>>
  touch(issue: QaIssueId): Promise<Result<readonly QaLaunchEntry[], QaHelperFault>>
  clean(issues: readonly QaIssueId[]): Promise<Result<readonly QaLaunchEntry[], QaHelperFault>>
}

const codeOf = (thrown: unknown) =>
  thrown instanceof Error && 'code' in thrown && typeof thrown.code === 'string' ? thrown.code : 'unknown'

async function readSecret(dir: string): Promise<Result<string, QaHelperFault>> {
  const file = join(dir, 'secret')
  try {
    const info = await lstat(file)
    if (!info.isFile() || (info.mode & 0o077) !== 0) return err({ reason: 'failed', code: 'EMODE' })
    const secret = (await readFile(file, 'utf8')).trim()
    return secret === '' ? err({ reason: 'failed', code: 'ESECRET' }) : ok(secret)
  } catch (thrown) {
    const code = codeOf(thrown)
    return err({ reason: code === 'ENOENT' ? 'unavailable' : 'failed', code })
  }
}

function sendLine(socketPath: string, payload: string, timeoutMs: number): Promise<Result<string, QaHelperFault>> {
  return new Promise((resolve) => {
    let settled = false
    const done = (result: Result<string, QaHelperFault>) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.destroy()
      resolve(result)
    }
    const socket = createConnection(socketPath)
    const timer = setTimeout(() => {
      done(err({ reason: 'unavailable', code: 'timeout' }))
    }, timeoutMs)
    let buf = ''
    socket.setEncoding('utf8')
    socket.on('connect', () => {
      socket.write(payload)
    })
    socket.on('data', (chunk: string) => {
      buf += chunk
      const nl = buf.indexOf('\n')
      if (nl >= 0) done(ok(buf.slice(0, nl)))
    })
    socket.on('end', () => {
      if (buf.trim() !== '') done(ok(buf.trim()))
      else done(err({ reason: 'unavailable', code: 'eof' }))
    })
    socket.on('error', (error) => {
      done(err({ reason: 'unavailable', code: codeOf(error) }))
    })
  })
}

function mapAnswer(answer: HelperAnswer): Result<readonly QaLaunchEntry[], QaHelperFault> {
  if (answer.ok) return ok(answer.launches)
  if (answer.fault === 'launchLimit' || answer.fault === 'launching' || answer.fault === 'noMethod')
    return err({ reason: 'notReady', state: answer.fault })
  return err({ reason: 'failed', code: answer.fault })
}

/** Real Unix-socket client for `com.ncc.qa-helper` running in `runDir`. */
export function createQaHelperClient(runDir: string): QaHelperPort {
  const socketPath = join(runDir, 'helper.sock')
  const call = async (command: string, timeoutMs: number): Promise<Result<readonly QaLaunchEntry[], QaHelperFault>> => {
    const secret = await readSecret(runDir)
    if (!secret.ok) return secret
    const reply = await sendLine(socketPath, `${secret.value}\n${command}\n`, timeoutMs)
    if (!reply.ok) return reply
    const parsed = readAnswer(reply.value)
    if (!parsed.ok) return err({ reason: 'failed', code: 'badReply' })
    return mapAnswer(parsed.value)
  }

  return {
    status: () => call('status', 5_000),
    // A launch runs `pnpm install` + server + vite + tailscale serve, so allow up to 3 minutes.
    launch: (issue, repo, head) => call(`launch ${issue} ${repo} ${head}`, 180_000),
    stop: (issue) => call(`stop ${issue}`, 30_000),
    stopAll: () => call('stop all', 30_000),
    touch: (issue) => call(`touch ${issue}`, 5_000),
    clean: (issues) => (issues.length === 0 ? call('status', 5_000) : call(`clean ${issues.join(' ')}`, 30_000)),
  }
}

/** In-memory fake QA helper for unit and API tests. */
export function createFakeQaHelper(
  initial: readonly QaLaunchEntry[] = [],
  host = `qa-host${tailnetSuffix}`,
): QaHelperPort & {
  readonly touched: QaIssueId[]
  readonly cleaned: QaIssueId[][]
  nextFault: QaHelperFault | null
} {
  const entries = new Map<QaIssueId, QaLaunchEntry>(initial.map((e) => [e.issue, e]))
  const touched: QaIssueId[] = []
  const cleaned: QaIssueId[][] = []
  let port = 5190
  const list = () => [...entries.values()]
  const fake: QaHelperPort & {
    readonly touched: QaIssueId[]
    readonly cleaned: QaIssueId[][]
    nextFault: QaHelperFault | null
  } = {
    touched,
    cleaned,
    nextFault: null,
    status: () => {
      if (fake.nextFault !== null) return Promise.resolve(err(fake.nextFault))
      return Promise.resolve(ok(list()))
    },
    launch: (issue, repo) => {
      if (fake.nextFault !== null) return Promise.resolve(err(fake.nextFault))
      if (!entries.has(issue) && entries.size >= 2)
        return Promise.resolve(err({ reason: 'notReady', state: 'launchLimit' }))
      entries.set(issue, { issue, repo, state: 'running', url: `https://${host}:${String(port++)}` })
      return Promise.resolve(ok(list()))
    },
    stop: (issue) => {
      if (fake.nextFault !== null) return Promise.resolve(err(fake.nextFault))
      entries.delete(issue)
      return Promise.resolve(ok(list()))
    },
    stopAll: () => {
      if (fake.nextFault !== null) return Promise.resolve(err(fake.nextFault))
      entries.clear()
      return Promise.resolve(ok([]))
    },
    touch: (issue) => {
      touched.push(issue)
      return Promise.resolve(ok(list()))
    },
    clean: (issues) => {
      cleaned.push([...issues])
      for (const issue of issues) entries.delete(issue)
      return Promise.resolve(ok(list()))
    },
  }
  return fake
}
