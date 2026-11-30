// Increment four disk brain writes: Edit details (R8) and Make a feature (R15, R16, R18).
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IdeaId, ProjectSlug } from '@bridge/contract'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDiskBrainWrites, featureMessage, updateMessage } from './diskBrainWrites.ts'
import { stubBrain } from './stubBrainWrites.ts'

let root: string
let brain: string
let chatRoot: string
let python: string

const ideaUuid = IdeaId.parse('11111111-1111-4111-8111-111111111111')
const slug = ProjectSlug.parse('alpha')

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'bridge-inc4-'))
  brain = join(root, 'engine')
  chatRoot = join(root, 'chat')
  python = join(root, 'python')
  await stubBrain(brain, chatRoot, python)
  await mkdir(join(brain, 'projects', slug, 'ideas'), { recursive: true })
  await mkdir(join(brain, 'projects', slug, 'product', 'features'), { recursive: true })
  await writeFile(
    join(brain, 'projects', slug, 'project.yaml'),
    'schema_version: 1\nslug: "alpha"\nname: "Alpha"\npurpose: "Initial"\nrepositories: []\nlinear: []\n',
  )
  await writeFile(
    join(brain, 'projects', slug, 'ideas', 'better-search.md'),
    [
      '---',
      `id: "${ideaUuid}"`,
      'type: idea',
      'state: open',
      "updated: '2026-11-20T00:00:00Z'",
      '---',
      '',
      '# Better search',
      '',
      'Make search instant.',
      '',
    ].join('\n'),
  )
  await writeFile(
    join(brain, 'projects', slug, 'product', 'features', 'README.md'),
    '# features\n\n- [f-001 Existing](f-001-existing.md): first.\n',
  )
  await writeFile(
    join(brain, 'projects', slug, 'product', 'features', 'f-001-existing.md'),
    '---\nid: f-001\ntype: feature\ntitle: "Existing"\ndisposition: exploring\n---\n',
  )
  await writeFile(
    join(brain, 'projects', slug, 'product', 'prd.md'),
    '# PRD\n\n## Features\n\n| ID | Feature | Disposition |\n| --- | --- | --- |\n| [f-001](features/f-001-existing.md) | Existing | exploring |\n',
  )
  const git = (...args: string[]) => execFileSync('git', ['-C', brain, ...args])
  git('add', '-A')
  git('commit', '-q', '-m', 'docs(projects): seed alpha')
})

afterEach(() => rm(root, { recursive: true, force: true }))

describe('createDiskBrainWrites increment four (Edit details & Make a feature)', () => {
  const make = () =>
    createDiskBrainWrites({
      brainDir: brain,
      chatRoot,
      python,
      helper: join(root, 'helper.py'),
      env: process.env,
    })

  it('updates project.yaml and commits only that file with a fixed message (R8, R18)', async () => {
    const res = await make().updateProject({ slug, name: 'Alpha Prime', purpose: 'Refined', icon: 'spark' })
    expect(res).toEqual({ ok: true, value: 'updated' })
    const yaml = await readFile(join(brain, 'projects', slug, 'project.yaml'), 'utf8')
    expect(yaml).toContain('name: "Alpha Prime"')
    expect(yaml).toContain('purpose: "Refined"')
    expect(yaml).toContain('icon: "spark"')
    const subject = execFileSync('git', ['-C', brain, 'log', '-1', '--pretty=%s'], { encoding: 'utf8' }).trim()
    expect(subject).toBe(updateMessage)
    expect(subject).not.toContain('Alpha Prime')
  })

  it('promotes an idea to f-002, updates indexes and idea state, and refuses a second promotion (R15, R16, R18)', async () => {
    const writes = make()
    const res = await writes.makeFeature({ slug, id: ideaUuid, at: '2026-11-30T12:00:00Z' })
    expect(res).toEqual({ ok: true, value: { ok: 'created', feature: 'f-002' } })

    const featureFile = await readFile(
      join(brain, 'projects', slug, 'product', 'features', 'f-002-better-search.md'),
      'utf8',
    )
    expect(featureFile).toContain('id: f-002')
    expect(featureFile).toContain('disposition: exploring')
    expect(featureFile).toContain('../../ideas/better-search.md')

    const ideaFile = await readFile(join(brain, 'projects', slug, 'ideas', 'better-search.md'), 'utf8')
    expect(ideaFile).toContain('state: in-design')
    expect(ideaFile).toContain('../product/features/f-002-better-search.md')

    const readme = await readFile(join(brain, 'projects', slug, 'product', 'features', 'README.md'), 'utf8')
    expect(readme).toContain('[f-002 Better search](f-002-better-search.md)')

    const prd = await readFile(join(brain, 'projects', slug, 'product', 'prd.md'), 'utf8')
    expect(prd).toContain('| [f-002](features/f-002-better-search.md) | Better search | exploring |')

    const subject = execFileSync('git', ['-C', brain, 'log', '-1', '--pretty=%s'], { encoding: 'utf8' }).trim()
    expect(subject).toBe(featureMessage)

    // Second promotion reports hasFeature without writing anything.
    expect(await writes.makeFeature({ slug, id: ideaUuid, at: '2026-11-30T12:05:00Z' })).toEqual({
      ok: true,
      value: 'hasFeature',
    })
  })

  it('returns noFeatures when the project has no product/features/ folder (R16)', async () => {
    await rm(join(brain, 'projects', slug, 'product'), { recursive: true, force: true })
    expect(await make().makeFeature({ slug, id: ideaUuid, at: '2026-11-30T12:00:00Z' })).toEqual({
      ok: true,
      value: 'noFeatures',
    })
  })
})
