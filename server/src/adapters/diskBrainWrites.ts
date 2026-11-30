// The brain's writes on disk (f-008, increment four). A new project runs the project-setup helper's `init` as
// `python -I` with an argument list, a time limit and only PATH, HOME, LANG and TMPDIR (its lock), makes
// `<chat root>/projects/<slug>/CLAUDE.md` and commits only its paths, with a fixed message and the brain's hooks. Each
// folder is checked by real path, so no symlink moves a write. A failed write after `init` removes the new folders and
// puts back the two index files, so a retry can make the project. A fault is a code only; no helper output is logged.
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { err, ok, type Result } from '@bridge/shared'
import { z } from 'zod'
import { IdeaState, type IdeaStateRequest, type ProjectSlug } from '@bridge/contract'
import type { BrainWriteFault, BrainWrites } from '../services/brainWrites.ts'
import { projectShim } from '../services/brainWrites.ts'
import { splitRecord } from './diskInbox.ts'
import { withIdeaState } from './ideaFrontMatter.ts'
import { maxIdeaBytes, readInside } from './projectIdeas.ts'

const runTimeoutMs = 30_000
/** The commit message of a new project: fixed, so no name the owner typed goes into it. */
export const createMessage = 'docs(projects): add a project from the Projects app'
/** The longest header the brain's commit-msg hook takes. */
const maxHeader = 72
/** The commit message of Park or Reopen: the slug as its scope when the header fits, else `projects`; never the title. */
export function ideaStateMessage(slug: ProjectSlug, state: IdeaStateRequest['state']): string {
  const subject = `${state === 'parked' ? 'park' : 'reopen'} an idea`
  const header = `chore(${slug}): ${subject}`
  return header.length <= maxHeader ? header : `chore(projects): ${subject}`
}
/** The files in the git folder that show another git command in progress. */
const busyMarks = ['index.lock', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply']
const InitReply = z.object({ ok: z.literal(true), created: z.boolean() })

export type DiskBrainWritesOptions = {
  readonly brainDir: string
  readonly chatRoot: string
  /** The Python of the helper's venv. */
  readonly python: string
  /** The helper, `toolkit/skills/project-setup/scripts/project_setup.py`. */
  readonly helper: string
  readonly env: Readonly<Record<string, string | undefined>>
}

type Ran = { ok: true; stdout: string } | { ok: false; code: string; stderr: string }

const run = (command: string, args: readonly string[], cwd: string, env: Record<string, string>) =>
  new Promise<Ran>((resolve) => {
    try {
      execFile(
        command,
        [...args],
        { cwd, env, timeout: runTimeoutMs, maxBuffer: 1024 ** 2, encoding: 'utf8' },
        (error, stdout, stderr) => {
          if (error === null) resolve({ ok: true, stdout })
          else {
            const code = typeof error.code === 'number' ? `exit-${String(error.code)}` : (error.code ?? 'unknown')
            resolve({ ok: false, code: error.killed === true ? 'timeout' : code, stderr })
          }
        },
      )
    } catch {
      resolve({ ok: false, code: 'spawn', stderr: '' })
    }
  })

const failed = (code: string): Result<never, BrainWriteFault> => err({ reason: 'failed', code })
const codeOf = (error: unknown) =>
  error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'unknown'
/** The value of `work`, or its errno code as the fault. */
const attempt = async <T>(work: () => Promise<T>): Promise<Result<T, BrainWriteFault>> => {
  try {
    return ok(await work())
  } catch (error) {
    return failed(codeOf(error))
  }
}
/** True when one of `paths` names an entry, a symlink too; a fault other than ENOENT throws. */
const anyExists = async (paths: readonly string[]) => {
  const entry = (path: string) =>
    lstat(path).then(
      () => true,
      (error: unknown) => {
        if (codeOf(error) === 'ENOENT') return false
        throw error
      },
    )
  return (await Promise.all(paths.map(entry))).includes(true)
}

export function createDiskBrainWrites(options: DiskBrainWritesOptions): BrainWrites {
  const { brainDir, chatRoot, python, helper, env } = options
  const kept: Record<string, string> = {}
  for (const key of ['PATH', 'HOME', 'LANG', 'TMPDIR']) {
    const value = env[key]
    if (value !== undefined) kept[key] = value
  }
  const gitEnv = { ...kept, GIT_TERMINAL_PROMPT: '0' }

  /** The real brain and the two real `projects` folders, each a plain folder in its root. */
  type Roots = { brain: string; brainProjects: string; chatProjects: string }
  const roots = async (): Promise<Result<Roots, BrainWriteFault>> => {
    try {
      const [brain, chat] = await Promise.all([realpath(brainDir), realpath(chatRoot)])
      const [brainProjects, chatProjects] = await Promise.all([
        realpath(join(brain, 'projects')),
        realpath(join(chat, 'projects')),
      ])
      if (brainProjects !== join(brain, 'projects') || chatProjects !== join(chat, 'projects')) return failed('symlink')
      return ok({ brain, brainProjects, chatProjects })
    } catch (error) {
      return failed(codeOf(error))
    }
  }
  const takenIn = (folders: readonly string[], slug: string) =>
    attempt(() => anyExists(folders.map((folder) => join(folder, slug))))
  const busy = async (brain: string): Promise<Result<boolean, BrainWriteFault>> => {
    const dir = await run('git', ['rev-parse', '--absolute-git-dir'], brain, gitEnv)
    if (!dir.ok) return failed(`git-${dir.code}`)
    return attempt(() => anyExists(busyMarks.map((mark) => join(dir.stdout.trim(), mark))))
  }
  const git = async (brain: string, args: readonly string[]): Promise<Result<void, BrainWriteFault>> => {
    const ran = await run('git', args, brain, gitEnv)
    if (ran.ok) return ok(undefined)
    return ran.stderr.includes('index.lock') ? err({ reason: 'busy' }) : failed(`git-${ran.code}`)
  }

  // One write at a time, so two creates that cross never commit each other's files.
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work)
    queue = next.catch(() => undefined)
    return next
  }

  return {
    async taken(slug) {
      const found = await roots()
      return found.ok ? takenIn([found.value.brainProjects, found.value.chatProjects], slug) : found
    },
    createProject: ({ slug, name, purpose, icon }) =>
      serial(async () => {
        const found = await roots()
        if (!found.ok) return found
        const { brain, brainProjects, chatProjects } = found.value
        const locked = await busy(brain)
        if (!locked.ok) return locked
        if (locked.value) return err({ reason: 'busy' })
        const taken = await takenIn([brainProjects, chatProjects], slug)
        if (!taken.ok) return taken
        if (taken.value) return ok('taken')
        const indexes = ['projects/AGENTS.md', 'projects/README.md']
        // Another chat's edit of an index file would go into this commit, and the undo would remove it.
        const edited = await run('git', ['status', '--porcelain', '--', ...indexes], brain, gitEnv)
        if (!edited.ok) return failed(`git-${edited.code}`)
        if (edited.stdout !== '') return err({ reason: 'busy' })
        const before = await attempt(() => Promise.all(indexes.map((path) => readFile(join(brain, path), 'utf8'))))
        if (!before.ok) return before
        const paths = [
          ...['README.md', 'AGENTS.md', 'CLAUDE.md', 'project.yaml'].map((file) => `projects/${slug}/${file}`),
          ...indexes,
        ]
        /** True once this write made the chat-root folder, so an undo never removes one that another process made. */
        let madeFolder = false
        /** Undoes this write: the brain home was not there before it, and the index files get their old text. */
        const undo = async (fault: Result<never, BrainWriteFault>) => {
          await run('git', ['reset', '-q', '--', ...paths], brain, gitEnv)
          try {
            await Promise.all([
              rm(join(brainProjects, slug), { recursive: true, force: true }),
              ...(madeFolder ? [rm(join(chatProjects, slug), { recursive: true, force: true })] : []),
              ...indexes.map((path, i) => writeFile(join(brain, path), before.value[i] ?? '')),
            ])
          } catch (error) {
            // The home may stay, so a retry is `taken`: the fault says so.
            return failed(`undo-${codeOf(error)}`)
          }
          return fault
        }
        // "--key=value", so a name that starts with "-" stays a value.
        const args = ['-I', helper, 'init', '--brain', '.', `--slug=${slug}`, `--name=${name}`]
        if (purpose !== '') args.push(`--purpose=${purpose}`)
        if (icon !== null) args.push(`--icon=${icon}`)
        const made = await run(python, args, brain, kept)
        // The helper writes its files one at a time, so a failed or killed run can leave a part of the home.
        if (!made.ok) return undo(failed(`init-${made.code}`))
        let reply: unknown
        try {
          reply = JSON.parse(made.stdout)
        } catch {
          return undo(failed('init-reply'))
        }
        const read = InitReply.safeParse(reply)
        if (!read.success) return undo(failed('init-reply'))
        if (!read.data.created) return ok('taken')
        try {
          await mkdir(join(chatProjects, slug))
          madeFolder = true
          await writeFile(join(chatProjects, slug, 'CLAUDE.md'), projectShim(slug), { flag: 'wx' })
        } catch (error) {
          return undo(failed(codeOf(error)))
        }
        const added = await git(brain, ['add', '--', ...paths])
        if (!added.ok) return undo(added)
        const committed = await git(brain, ['commit', '-q', '-m', createMessage, '--', ...paths])
        return committed.ok ? ok('created') : undo(committed)
      }),
    setIdeaState: ({ slug, id, state, at }) =>
      serial(async () => {
        const found = await roots()
        if (!found.ok) return found
        const { brain, brainProjects } = found.value
        const locked = await busy(brain)
        if (!locked.ok) return locked
        if (locked.value) return err({ reason: 'busy' })
        const folder = join(brainProjects, slug, 'ideas')
        const real = await attempt(async () => {
          try {
            return await realpath(folder)
          } catch (error) {
            if (codeOf(error) === 'ENOENT') return null
            throw error
          }
        })
        if (!real.ok) return real
        if (real.value === null) return ok('notFound')
        // The project and its ideas folder are real folders, so no link moves the write.
        if (real.value !== folder) return failed('symlink')
        const entries = await attempt(() => readdir(folder, { withFileTypes: true }))
        if (!entries.ok) return entries
        const matches: { name: string; text: string; state: unknown }[] = []
        for (const entry of entries.value) {
          if (!entry.isFile() || !entry.name.endsWith('.md')) continue
          const read = await attempt(() => readInside(folder, join(folder, entry.name), maxIdeaBytes))
          if (!read.ok) return read
          if (read.value === null) continue
          let front: ReturnType<typeof splitRecord>
          try {
            front = splitRecord(read.value)
          } catch {
            continue
          }
          if (front?.front.type === 'idea' && front.front.id === id)
            matches.push({ name: entry.name, text: read.value, state: front.front.state })
        }
        // Two records with one ID: the write never picks one.
        if (matches.length > 1) return failed('EBADDATA')
        const [match] = matches
        if (match === undefined) return ok('notFound')
        const edit = withIdeaState(match.text, state, at)
        if (!edit.ok) return failed(edit.code)
        // The page shows the state the reads' parser gives (a missing or unknown one is open); a line the edit reads
        // otherwise, such as `state: "park\x65d"` (the reads decode the escape), would answer from another state.
        const shown = IdeaState.safeParse(match.state)
        if ((shown.success ? shown.data : 'open') !== edit.before) return failed('EBADDATA')
        if (edit.before === state) return ok('same')
        if (state === 'open' && edit.before !== 'parked') return ok('notParked')
        const path = `projects/${slug}/ideas/${match.name}`
        // Another chat's edit of the record would go into this commit, and the undo would remove it.
        const edited = await run('git', ['status', '--porcelain', '--', path], brain, gitEnv)
        if (!edited.ok) return failed(`git-${edited.code}`)
        if (edited.stdout !== '') return err({ reason: 'busy' })
        const file = join(folder, match.name)
        /**
         * Replaces the record in one rename, with its mode, only while it still holds `expected`: another chat's edit
         * after the status check stays, and this write is `busy`.
         */
        const replace = (text: string, expected: string) =>
          attempt(async () => {
            const temporary = join(folder, `.${randomUUID()}.tmp`)
            try {
              await writeFile(temporary, text, { flag: 'wx', mode: (await stat(file)).mode & 0o777 })
              if ((await readFile(file, 'utf8')) !== expected) return false
              await rename(temporary, file)
              return true
            } finally {
              await rm(temporary, { force: true })
            }
          })
        const written = await replace(edit.text, match.text)
        if (!written.ok) return written
        if (!written.value) return err({ reason: 'busy' })
        const undo = async (fault: Result<never, BrainWriteFault>) => {
          await run('git', ['reset', '-q', '--', path], brain, gitEnv)
          const back = await replace(match.text, edit.text)
          return back.ok && back.value ? fault : failed('undo')
        }
        const added = await git(brain, ['add', '--', path])
        if (!added.ok) return undo(added)
        const committed = await git(brain, ['commit', '-q', '-m', ideaStateMessage(slug, state), '--', path])
        return committed.ok ? ok('set') : undo(committed)
      }),
  }
}
