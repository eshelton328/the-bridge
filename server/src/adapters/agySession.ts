// Resolves an Antigravity (`agy`) pane's active conversation ID and transcript
// file path from the running `agy` process's open files (`presence/<id>.lock`,
// `conversations/<id>.db`, `brain/<id>`) or CLI flags (`--conversation` /
// `--resume` / `-r`). Nothing logs paths or conversation content.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const lsofTimeoutMs = 2_000
const lsofMaxBuffer = 2 * 1024 * 1024

/** A safe Antigravity conversation ID segment: no slash, dot or path traversal. */
export const agyConversationIdPattern = /^[A-Za-z0-9_-]{1,100}$/

/** Default Antigravity CLI state folder under the owner's home directory. */
export const defaultAgyDir = (home: string): string => join(home, '.gemini', 'antigravity-cli')

/** Lists open file paths of `pid` via `lsof` (argument list, never a shell); empty on failure. */
export async function openFilesOfPid(pid: number): Promise<readonly string[]> {
  if (!Number.isInteger(pid) || pid <= 0) return []
  try {
    const { stdout } = await execFileAsync('lsof', ['-nP', '-Fn', '-p', String(pid)], {
      timeout: lsofTimeoutMs,
      maxBuffer: lsofMaxBuffer,
      encoding: 'utf8',
      env: { PATH: process.env['PATH'] ?? '/usr/sbin:/usr/bin:/bin' },
    })
    return stdout
      .split('\n')
      .filter((line) => line.startsWith('n/'))
      .map((line) => line.slice(1))
  } catch {
    return []
  }
}

/**
 * Picks the active Antigravity conversation ID from a process's open files under `agyDir`:
 * `presence/<id>.lock` first (the active conversation lock), then `conversations/<id>.db*`,
 * then `brain/<id>`.
 */
export function agyConversationFromOpenFiles(paths: readonly string[], agyDir: string): string | undefined {
  const root = resolve(agyDir)
  let fromPresence: string | undefined
  let fromDb: string | undefined
  let fromBrain: string | undefined
  for (const raw of paths) {
    const rel = relative(root, raw)
    if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) continue
    const parts = rel.split(sep)
    const dir = parts[0]
    const entry = parts[1]
    if (dir === undefined || entry === undefined) continue
    if (dir === 'presence' && parts.length === 2 && entry.endsWith('.lock')) {
      const id = entry.slice(0, -'.lock'.length)
      if (agyConversationIdPattern.test(id)) fromPresence ??= id
    } else if (dir === 'conversations' && parts.length === 2) {
      const match = /^([A-Za-z0-9_-]{1,100})\.db(?:-(?:wal|shm))?$/.exec(entry)
      if (match?.[1] !== undefined) fromDb ??= match[1]
    } else if (dir === 'brain' && agyConversationIdPattern.test(entry)) {
      fromBrain ??= entry
    }
  }
  return fromPresence ?? fromDb ?? fromBrain
}

/** Reads `--conversation`, `--resume` or `-r` from an `agy` process's argv, if safe. */
export function agyConversationFromArgv(argv: readonly string[] | null | undefined): string | undefined {
  if (!argv) return undefined
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === undefined) continue
    if (arg === '--conversation' || arg === '--resume' || arg === '-r') {
      const next = argv[i + 1]
      if (next !== undefined && agyConversationIdPattern.test(next)) return next
    } else if (arg.startsWith('--conversation=')) {
      const value = arg.slice('--conversation='.length)
      if (agyConversationIdPattern.test(value)) return value
    } else if (arg.startsWith('--resume=')) {
      const value = arg.slice('--resume='.length)
      if (agyConversationIdPattern.test(value)) return value
    }
  }
  return undefined
}

/**
 * The transcript JSONL file path for an Antigravity conversation ID under `agyDir`:
 * prefers `transcript_full.jsonl` (untruncated text), falling back to `transcript.jsonl`
 * only when the full file is absent and the compact file exists.
 */
export function agyTranscriptPath(agyDir: string, conversationId: string): string | undefined {
  if (!agyConversationIdPattern.test(conversationId)) return undefined
  const logsDir = join(agyDir, 'brain', conversationId, '.system_generated', 'logs')
  const full = join(logsDir, 'transcript_full.jsonl')
  if (existsSync(full)) return full
  const compact = join(logsDir, 'transcript.jsonl')
  return existsSync(compact) ? compact : full
}
