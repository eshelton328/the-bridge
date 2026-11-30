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
import { FeatureId, IdeaState, type IdeaStateRequest, type ProjectSlug } from '@bridge/contract'
import type { BrainWriteFault, BrainWrites } from '../services/brainWrites.ts'
import { projectShim, slugOf } from '../services/brainWrites.ts'
import { splitRecord } from './diskInbox.ts'
import { withIdeaState } from './ideaFrontMatter.ts'
import { maxIdeaBytes, readInside } from './projectIdeas.ts'
import { withProjectDetails } from './projectYamlEdit.ts'

const runTimeoutMs = 30_000
/** The commit message of a new project: fixed, so no name the owner typed goes into it. */
export const createMessage = 'docs(projects): add a project from the Projects app'
/** The commit message of Edit details (R8): fixed, so no name or description goes into it. */
export const updateMessage = 'docs(projects): update project details from the Projects app'
/** The commit message of Make a feature (R15): fixed, so no idea title goes into it. */
export const featureMessage = 'docs(projects): promote an idea to a feature'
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
    updateProject: ({ slug, name, purpose, icon }) =>
      serial(async () => {
        const found = await roots()
        if (!found.ok) return found
        const { brain, brainProjects } = found.value
        const locked = await busy(brain)
        if (!locked.ok) return locked
        if (locked.value) return err({ reason: 'busy' })
        const projectDir = join(brainProjects, slug)
        const realDir = await attempt(async () => {
          try {
            return await realpath(projectDir)
          } catch (error) {
            if (codeOf(error) === 'ENOENT') return null
            throw error
          }
        })
        if (!realDir.ok) return realDir
        if (realDir.value === null) return ok('notFound')
        if (realDir.value !== projectDir) return failed('symlink')
        const yamlFile = join(projectDir, 'project.yaml')
        const before = await attempt(() => readInside(projectDir, yamlFile, 64 * 1024))
        if (!before.ok) return before
        const beforeText = before.value
        if (beforeText === null) return ok('notFound')
        const edit = withProjectDetails(beforeText, { name, purpose, icon })
        if (!edit.ok) return failed(edit.code)
        if (edit.text === beforeText) return ok('updated')
        const path = `projects/${slug}/project.yaml`
        const edited = await run('git', ['status', '--porcelain', '--', path], brain, gitEnv)
        if (!edited.ok) return failed(`git-${edited.code}`)
        if (edited.stdout !== '') return err({ reason: 'busy' })
        const replace = (text: string, expected: string) =>
          attempt(async () => {
            const temporary = join(projectDir, `.${randomUUID()}.tmp`)
            try {
              await writeFile(temporary, text, { flag: 'wx', mode: (await stat(yamlFile)).mode & 0o777 })
              if ((await readFile(yamlFile, 'utf8')) !== expected) return false
              await rename(temporary, yamlFile)
              return true
            } finally {
              await rm(temporary, { force: true })
            }
          })
        const written = await replace(edit.text, beforeText)
        if (!written.ok) return written
        if (!written.value) return err({ reason: 'busy' })
        const undo = async (fault: Result<never, BrainWriteFault>) => {
          await run('git', ['reset', '-q', '--', path], brain, gitEnv)
          const back = await replace(beforeText, edit.text)
          return back.ok && back.value ? fault : failed('undo')
        }
        const added = await git(brain, ['add', '--', path])
        if (!added.ok) return undo(added)
        const committed = await git(brain, ['commit', '-q', '-m', updateMessage, '--', path])
        return committed.ok ? ok('updated') : undo(committed)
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
    makeFeature: ({ slug, id, at }) =>
      serial(async () => {
        const found = await roots()
        if (!found.ok) return found
        const { brain, brainProjects } = found.value
        const locked = await busy(brain)
        if (!locked.ok) return locked
        if (locked.value) return err({ reason: 'busy' })
        const projectDir = join(brainProjects, slug)
        const ideasDir = join(projectDir, 'ideas')
        const featuresDir = join(projectDir, 'product', 'features')
        const resolveDir = (dir: string) =>
          attempt(async () => {
            try {
              return await realpath(dir)
            } catch (error) {
              if (codeOf(error) === 'ENOENT') return null
              throw error
            }
          })
        const [realIdeas, realFeatures] = await Promise.all([resolveDir(ideasDir), resolveDir(featuresDir)])
        if (!realIdeas.ok) return realIdeas
        if (!realFeatures.ok) return realFeatures
        if (realIdeas.value === null) return ok('notFound')
        if (realIdeas.value !== ideasDir) return failed('symlink')
        if (realFeatures.value === null) return ok('noFeatures')
        if (realFeatures.value !== featuresDir) return failed('symlink')

        const ideaEntries = await attempt(() => readdir(ideasDir, { withFileTypes: true }))
        if (!ideaEntries.ok) return ideaEntries
        const matches: { name: string; text: string; title: string; body: string }[] = []
        for (const entry of ideaEntries.value) {
          if (!entry.isFile() || !entry.name.endsWith('.md')) continue
          const read = await attempt(() => readInside(ideasDir, join(ideasDir, entry.name), maxIdeaBytes))
          if (!read.ok) return read
          if (read.value === null) continue
          let front: ReturnType<typeof splitRecord>
          try {
            front = splitRecord(read.value)
          } catch {
            continue
          }
          if (front?.front.type === 'idea' && front.front.id === id) {
            const heading = /^#\s+(.+)$/m.exec(front.body)?.[1]?.trim()
            const title =
              (typeof front.front.title === 'string' && front.front.title.trim() !== ''
                ? front.front.title.trim()
                : null) ??
              heading ??
              entry.name.replace(/\.md$/, '')
            matches.push({ name: entry.name, text: read.value, title, body: front.body })
          }
        }
        if (matches.length > 1) return failed('EBADDATA')
        const [match] = matches
        if (match === undefined) return ok('notFound')
        if (/\(\.\.\/product\/features\/f-\d{3,}/.test(match.body)) return ok('hasFeature')

        const featureEntries = await attempt(() => readdir(featuresDir, { withFileTypes: true }))
        if (!featureEntries.ok) return featureEntries
        let maxNum = 0
        for (const entry of featureEntries.value) {
          const m = /^f-(\d{3,})(?:[-.]|$)/.exec(entry.name)
          if (m?.[1] !== undefined) maxNum = Math.max(maxNum, Number(m[1]))
        }
        const featureId = FeatureId.parse(`f-${String(maxNum + 1).padStart(3, '0')}`)
        const featureSlug = slugOf(match.title) ?? 'idea'
        const featureFileName = `${featureId}-${featureSlug}.md`
        const featurePath = `projects/${slug}/product/features/${featureFileName}`
        const ideaPath = `projects/${slug}/ideas/${match.name}`
        const readmePath = `projects/${slug}/product/features/README.md`
        const prdPath = `projects/${slug}/product/prd.md`

        const stateEdit = withIdeaState(match.text, 'in-design', at)
        if (!stateEdit.ok) return failed(stateEdit.code)
        const eol = stateEdit.text.includes('\r\n') ? '\r\n' : '\n'
        const trimmedIdea = stateEdit.text.replace(/(?:\r?\n)+$/, '')
        const nextIdeaText = `${trimmedIdea}${eol}${eol}Feature: [${featureId} ${match.title}](../product/features/${featureFileName})${eol}`

        const featureText = [
          '---',
          `id: ${featureId}`,
          'type: feature',
          `title: ${JSON.stringify(match.title)}`,
          'disposition: exploring',
          '---',
          '',
          `# ${match.title}`,
          '',
          `Promoted from idea [${match.title}](../../ideas/${match.name}).`,
          '',
        ].join('\n')

        const readOptional = async (folder: string, filePath: string) =>
          attempt(async () => {
            try {
              return await readInside(folder, filePath, maxIdeaBytes)
            } catch (error) {
              if (codeOf(error) === 'ENOENT') return null
              throw error
            }
          })
        const productDir = join(projectDir, 'product')
        const [readmeBefore, prdBefore] = await Promise.all([
          readOptional(featuresDir, join(featuresDir, 'README.md')),
          readOptional(productDir, join(productDir, 'prd.md')),
        ])
        if (!readmeBefore.ok) return readmeBefore
        if (!prdBefore.ok) return prdBefore

        const readmeBullet = `- [${featureId} ${match.title}](${featureFileName}): exploring, promoted from idea.`
        let nextReadme: string | null = null
        if (readmeBefore.value !== null) {
          const lines = readmeBefore.value.replace(/\r?\n$/, '').split(/\r?\n/)
          let insertAt = lines.length
          for (let i = lines.length - 1; i >= 0; i--) {
            if (/^- \[f-\d{3,}/.test(lines[i] ?? '')) {
              insertAt = i + 1
              break
            }
          }
          lines.splice(insertAt, 0, readmeBullet)
          nextReadme = `${lines.join('\n')}\n`
        }

        const prdRow = `| [${featureId}](features/${featureFileName}) | ${match.title.replaceAll('|', '\\|')} | exploring |`
        let nextPrd: string | null = null
        if (prdBefore.value !== null) {
          const lines = prdBefore.value.replace(/\r?\n$/, '').split(/\r?\n/)
          const featuresHeading = lines.findIndex((l) => /^##\s+Features\b/i.test(l.trim()))
          if (featuresHeading >= 0) {
            let lastRow = -1
            for (let i = featuresHeading + 1; i < lines.length; i++) {
              const line = lines[i] ?? ''
              if (/^##\s+/.test(line.trim())) break
              if (line.trimStart().startsWith('|')) lastRow = i
            }
            if (lastRow >= 0) {
              lines.splice(lastRow + 1, 0, prdRow)
              nextPrd = `${lines.join('\n')}\n`
            }
          }
        }

        const paths = [
          featurePath,
          ideaPath,
          ...(nextReadme !== null ? [readmePath] : []),
          ...(nextPrd !== null ? [prdPath] : []),
        ]
        const edited = await run('git', ['status', '--porcelain', '--', ...paths], brain, gitEnv)
        if (!edited.ok) return failed(`git-${edited.code}`)
        if (edited.stdout !== '') return err({ reason: 'busy' })

        const undo = async (fault: Result<never, BrainWriteFault>) => {
          await run('git', ['reset', '-q', '--', ...paths], brain, gitEnv)
          try {
            await rm(join(brain, featurePath), { force: true })
            await writeFile(join(brain, ideaPath), match.text)
            if (nextReadme !== null && readmeBefore.value !== null)
              await writeFile(join(brain, readmePath), readmeBefore.value)
            if (nextPrd !== null && prdBefore.value !== null) await writeFile(join(brain, prdPath), prdBefore.value)
          } catch (error) {
            return failed(`undo-${codeOf(error)}`)
          }
          return fault
        }

        try {
          await writeFile(join(brain, featurePath), featureText, { flag: 'wx' })
          await writeFile(join(brain, ideaPath), nextIdeaText)
          if (nextReadme !== null) await writeFile(join(brain, readmePath), nextReadme)
          if (nextPrd !== null) await writeFile(join(brain, prdPath), nextPrd)
        } catch (error) {
          return undo(failed(codeOf(error)))
        }

        const added = await git(brain, ['add', '--', ...paths])
        if (!added.ok) return undo(added)
        const committed = await git(brain, ['commit', '-q', '-m', featureMessage, '--', ...paths])
        return committed.ok ? ok({ ok: 'created', feature: featureId }) : undo(committed)
      }),
  }
}
