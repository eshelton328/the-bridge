// Park and Reopen on a scratch git brain with the brain's commit-msg hook, never the real brain. The hook is the
// brain's own file when this machine has the brain, else the copy beside this test (`brainCommitMsg.sh`), which the
// test `brainCommitMsg.test.ts` holds equal to it.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { IdeaId, ProjectSlug } from '@bridge/contract'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDiskBrainWrites, ideaStateMessage } from './diskBrainWrites.ts'
import { stubBrain } from './stubBrainWrites.ts'

const pinnedHook = join(dirname(fileURLToPath(import.meta.url)), 'brainCommitMsg.sh')
const brainHook = join(homedir(), 'ncc-1701', 'engine', 'toolkit', 'hooks', 'commit-msg')
const slug = ProjectSlug.parse('new-app')
const id = IdeaId.parse('0b7f2c1e-4d3a-4f6b-9a8c-1e2d3c4b5a69')
const at = '2026-11-29T18:00:00Z'
const old = '2026-11-23T15:59:24Z'
const idea = (state: string, updated = old, eol = '\n') =>
  [
    '---',
    `id: ${id}`,
    'type: idea',
    'title: Speech to text',
    `state: ${state}`,
    `updated: '${updated}'`,
    '---',
    '# Speech',
    '',
    'Body.',
    '',
  ].join(eol)

let dir: string
let brain: string
let record: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bridge-ideas-'))
  brain = join(dir, 'engine')
  await stubBrain(brain, dir, join(dir, 'python'))
  await mkdir(join(brain, 'toolkit', 'hooks'), { recursive: true })
  await mkdir(join(brain, 'toolkit', 'rules'))
  await mkdir(join(brain, 'projects', slug, 'ideas'), { recursive: true })
  await copyFile(existsSync(brainHook) ? brainHook : pinnedHook, join(brain, 'toolkit', 'hooks', 'commit-msg'))
  await chmod(join(brain, 'toolkit', 'hooks', 'commit-msg'), 0o755)
  await writeFile(join(brain, 'toolkit', 'rules', 'commits-and-prs.md'), '# Commits\n')
  record = join(brain, 'projects', slug, 'ideas', 'speech.md')
  await writeFile(record, idea('open'))
  git('config', 'core.hooksPath', 'toolkit/hooks')
  git('add', '-A')
  git('commit', '-q', '-m', 'docs: add the scratch hook and an idea')
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const git = (...args: string[]) => execFileSync('git', ['-C', brain, ...args], { encoding: 'utf8', stdio: 'pipe' })
const writes = () =>
  createDiskBrainWrites({
    brainDir: brain,
    chatRoot: dir,
    python: join(dir, 'python'),
    helper: '/h.py',
    env: process.env,
  })
const set = (state: 'parked' | 'open', idOf = id) => writes().setIdeaState({ slug, id: idOf, state, at })
const commit = (message: string) => {
  git('add', '-A')
  git('commit', '-q', '-m', message)
}

describe('setIdeaState', () => {
  it('parks an idea: only its two lines change, and the commit has only its file, through the brain hook', async () => {
    expect(() => git('commit', '-q', '--allow-empty', '-m', 'Not a conventional header')).toThrow()
    await writeFile(join(brain, 'projects', 'AGENTS.md'), '# changed\n')
    expect(await set('parked')).toEqual({ ok: true, value: 'set' })
    expect(await readFile(record, 'utf8')).toBe(idea('parked', at))
    expect(git('log', '-1', '--format=%s')).toBe('chore(new-app): park an idea\n')
    expect(git('show', '--name-only', '--format=', 'HEAD')).toBe('projects/new-app/ideas/speech.md\n')
    expect(git('status', '--porcelain')).toBe(' M projects/AGENTS.md\n')
  })

  it('reopens only a parked idea, and the same state writes nothing', async () => {
    expect(await set('open')).toEqual({ ok: true, value: 'same' })
    expect(await set('parked')).toEqual({ ok: true, value: 'set' })
    expect(await set('parked')).toEqual({ ok: true, value: 'same' })
    expect(await set('open')).toEqual({ ok: true, value: 'set' })
    expect(git('log', '-1', '--format=%s')).toBe('chore(new-app): reopen an idea\n')
    await writeFile(record, idea('in-design'))
    commit('docs: design the idea')
    const head = git('rev-parse', 'HEAD')
    expect(await set('open')).toEqual({ ok: true, value: 'notParked' })
    expect(git('rev-parse', 'HEAD')).toBe(head)
    expect(await readFile(record, 'utf8')).toBe(idea('in-design'))
  })

  it('keeps a CRLF record byte for byte but for its two lines', async () => {
    await writeFile(record, idea('open', old, '\r\n'))
    commit('docs: write the idea with CRLF')
    expect(await set('parked')).toEqual({ ok: true, value: 'set' })
    expect(await readFile(record, 'utf8')).toBe(idea('parked', at, '\r\n'))
  })

  it('refuses two records with one ID and a record with two state lines, and writes nothing', async () => {
    await copyFile(record, join(brain, 'projects', slug, 'ideas', 'copy.md'))
    commit('docs: copy the idea')
    expect(await set('parked')).toEqual({ ok: false, error: { reason: 'failed', code: 'EBADDATA' } })
    await rm(join(brain, 'projects', slug, 'ideas', 'copy.md'))
    const twice = idea('open').replace('state: open', 'state: open\nstate: parked')
    await writeFile(record, twice)
    commit('docs: give the idea two states')
    expect(await set('parked')).toEqual({ ok: false, error: { reason: 'failed', code: 'EBADDATA' } })
    expect(await readFile(record, 'utf8')).toBe(twice)
    expect(git('status', '--porcelain')).toBe('')
  })

  it('answers notFound for another ID or project, and refuses an ideas folder that is a symlink', async () => {
    expect(await set('parked', IdeaId.parse('1b7f2c1e-4d3a-4f6b-9a8c-1e2d3c4b5a69'))).toEqual({
      ok: true,
      value: 'notFound',
    })
    expect(await writes().setIdeaState({ slug: ProjectSlug.parse('other-app'), id, state: 'parked', at })).toEqual({
      ok: true,
      value: 'notFound',
    })
    await mkdir(join(dir, 'outside'))
    await writeFile(join(dir, 'outside', 'speech.md'), idea('open'))
    await mkdir(join(brain, 'projects', 'linked'))
    await symlink(join(dir, 'outside'), join(brain, 'projects', 'linked', 'ideas'))
    const linked = await writes().setIdeaState({ slug: ProjectSlug.parse('linked'), id, state: 'parked', at })
    expect(linked).toEqual({ ok: false, error: { reason: 'failed', code: 'symlink' } })
    expect(await readFile(join(dir, 'outside', 'speech.md'), 'utf8')).toBe(idea('open'))
  })

  it('is busy while the record has an edit or the index is locked, with nothing written', async () => {
    await writeFile(record, idea('open', '2026-11-28T00:00:00Z'))
    expect(await set('parked')).toEqual({ ok: false, error: { reason: 'busy' } })
    expect(await readFile(record, 'utf8')).toBe(idea('open', '2026-11-28T00:00:00Z'))
    git('checkout', '--', '.')
    await writeFile(join(brain, '.git', 'index.lock'), '')
    expect(await set('parked')).toEqual({ ok: false, error: { reason: 'busy' } })
    expect(await readFile(record, 'utf8')).toBe(idea('open'))
  })

  it('names the project in the header only while the header fits the hook', () => {
    expect(ideaStateMessage(slug, 'open')).toBe('chore(new-app): reopen an idea')
    const long = ProjectSlug.parse(`a${'-b'.repeat(25)}`)
    expect(ideaStateMessage(long, 'parked')).toBe(`chore(${long}): park an idea`)
    expect(ideaStateMessage(long, 'open')).toBe('chore(projects): reopen an idea')
  })

  it('refuses a state line that the reads and the edit read otherwise, and writes nothing', async () => {
    await writeFile(record, idea(String.raw`"park\x65d"`))
    commit('docs: note the state')
    const head = git('rev-parse', 'HEAD')
    for (const state of ['open', 'parked'] as const)
      expect(await set(state)).toEqual({
        ok: false,
        error: { reason: 'failed', code: 'EBADDATA' },
      })
    expect(await readFile(record, 'utf8')).toBe(idea(String.raw`"park\x65d"`))
    expect(git('rev-parse', 'HEAD')).toBe(head)
  })

  it("keeps another chat's edit made after the status check, with no commit", async () => {
    const bin = join(dir, 'bin')
    await mkdir(bin)
    const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim()
    // A git that, after `git status`, edits the record as another chat would.
    await writeFile(
      join(bin, 'git'),
      `#!/bin/sh\n"${realGit}" "$@"; code=$?\n[ "$1" = status ] && printf 'More.\\n' >> "${record}"\nexit $code\n`,
    )
    await chmod(join(bin, 'git'), 0o755)
    const head = git('rev-parse', 'HEAD')
    const raced = createDiskBrainWrites({
      brainDir: brain,
      chatRoot: dir,
      python: join(dir, 'python'),
      helper: '/h.py',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
    })
    expect(await raced.setIdeaState({ slug, id, state: 'parked', at })).toEqual({
      ok: false,
      error: { reason: 'busy' },
    })
    expect(await readFile(record, 'utf8')).toBe(`${idea('open')}More.\n`)
    expect(git('rev-parse', 'HEAD')).toBe(head)
  })

  it('puts the record back when the commit fails', async () => {
    const hook = join(brain, 'toolkit', 'hooks', 'pre-commit')
    await writeFile(hook, '#!/bin/sh\nexit 1\n')
    await chmod(hook, 0o755)
    expect(await set('parked')).toEqual({ ok: false, error: { reason: 'failed', code: 'git-exit-1' } })
    expect(await readFile(record, 'utf8')).toBe(idea('open'))
    expect(git('status', '--porcelain', '--', 'projects')).toBe('')
  })
})
