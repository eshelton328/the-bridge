import { ArchitectureModel, type SystemFacts } from '@bridge/contract'
import { describe, expect, it } from 'vitest'
import { sampleFacts } from '../adapters/systemFactsContract.ts'
import { modelOf } from './architectureRules.ts'
import { type RepositoryModel, systemModelOf } from './systemDiagram.ts'

const pkg = (name: string, dependencies: Record<string, string>) => JSON.stringify({ name, dependencies })
/** A the-bridge-shaped workspace: a web app, a layered server with herdr and claude adapters, and shared code. */
const bridge = modelOf(
  [
    { path: 'package.json', text: pkg('the-bridge', {}) },
    {
      path: 'web/package.json',
      text: pkg('@bridge/web', {
        react: '1',
        'react-dom': '1',
        '@bridge/shared': 'workspace:*',
        'component-library-1701': '1',
      }),
    },
    { path: 'server/package.json', text: pkg('@bridge/server', { hono: '1', '@bridge/shared': 'workspace:*' }) },
    { path: 'shared/package.json', text: pkg('@bridge/shared', {}) },
  ],
  {
    others: ['component-library-1701'],
    paths: [
      'server/src/adapters/herdrAgents.ts',
      'server/src/adapters/claudeTranscript.ts',
      'server/src/routes/app.ts',
      'server/src/services/inbox.ts',
    ],
  },
)
const library = modelOf([{ path: 'package.json', text: pkg('@eshelton328/component-library-1701', { react: '1' }) }])

const run = (facts: SystemFacts | null) => {
  if (bridge === null || library === null) throw new Error('fixture model')
  return systemModelOf(
    [
      { id: 'the-bridge', model: bridge },
      { id: 'component-library-1701', model: library },
    ],
    facts,
    'mac-mini',
  )
}

describe('systemModelOf', () => {
  it('makes a container view the contract takes, with the facts parts and the machine boundary', () => {
    const result = run(sampleFacts)
    if (!result.ok) throw new Error(result.error.code)
    expect(ArchitectureModel.safeParse(result.value).success).toBe(true)
    const model = result.value
    expect(model.view).toBe('container')
    expect(model.stack).toEqual([])
    expect(model.boundaries).toEqual([{ id: 'm0', label: 'Mac (mac-mini)', kind: 'machine' }])
    expect(model.parts.map((p) => p.id)).toEqual([
      'the-bridge/server',
      'the-bridge/web',
      'system.herdr',
      'system.claude',
      'repo.component-library-1701',
      'fact.device',
      'fact.proxy',
    ])
    const byId = new Map(model.parts.map((p) => [p.id, p]))
    expect(byId.get('the-bridge/web')).toMatchObject({
      name: 'the-bridge web',
      shape: 'webApp',
      boundary: 'm0',
      where: 'the-bridge · web/',
    })
    expect(byId.get('the-bridge/server')?.boundary).toBe('m0')
    expect(byId.get('repo.component-library-1701')?.boundary).toBeUndefined()
    expect(byId.get('fact.device')?.boundary).toBeUndefined()
    expect(byId.get('fact.proxy')?.boundary).toBe('m0')
    expect(byId.get('system.herdr')?.where).toBe('runs the chats in panes')
  })

  it('joins the facts arrows and the repository arrows that cross containers', () => {
    const result = run(sampleFacts)
    if (!result.ok) throw new Error(result.error.code)
    const arrows = result.value.arrows.map((a) => `${a.from} > ${a.to}`)
    expect(arrows).toContain('fact.device > fact.proxy')
    expect(arrows).toContain('fact.proxy > the-bridge/web')
    expect(arrows).toContain('the-bridge/web > repo.component-library-1701')
    expect(arrows).toContain('the-bridge/server > system.herdr')
    expect(arrows.filter((a) => a.startsWith('the-bridge/server > the-bridge/server'))).toEqual([])
  })

  it('fails bad-facts when a facts arrow names no part', () => {
    const stale = { ...sampleFacts, arrows: [{ from: 'proxy', to: 'the-bridge/app', label: 'serves' }] }
    expect(run(stale)).toEqual({ ok: false, error: { reason: 'failed', code: 'bad-facts' } })
  })

  it('fails bad-facts when a note names no part', () => {
    const stale = { ...sampleFacts, notes: { 'system.tmux': 'runs the chats' } }
    expect(run(stale)).toEqual({ ok: false, error: { reason: 'failed', code: 'bad-facts' } })
  })

  it('keeps a nested package path, so apps/web and apps/api stay two containers with their arrow', () => {
    const apps = modelOf(
      [
        { path: 'package.json', text: pkg('apps', {}) },
        { path: 'apps/web/package.json', text: pkg('@apps/web', { 'react-dom': '1', '@apps/api': 'workspace:*' }) },
        { path: 'apps/api/package.json', text: pkg('@apps/api', { hono: '1' }) },
      ],
      { others: [], paths: ['apps/api/src/routes/app.ts', 'apps/api/src/adapters/diskStore.ts'] },
    )
    if (apps === null) throw new Error('fixture model')
    const result = systemModelOf([{ id: 'apps', model: apps }], null, 'mac-mini')
    if (!result.ok) throw new Error(result.error.code)
    expect(ArchitectureModel.safeParse(result.value).success).toBe(true)
    expect(result.value.parts.filter((p) => p.boundary === 'm0' && p.ours).map((p) => p.id)).toEqual([
      'apps/apps/api',
      'apps/apps/web',
    ])
    expect(result.value.arrows.map((a) => `${a.from} > ${a.to}`)).toContain('apps/apps/web > apps/apps/api')
  })

  it("keeps a library-only repository's outer services and its arrows to them", () => {
    const sdk = modelOf([
      { path: 'package.json', text: pkg('sdk', {}) },
      { path: 'packages/sdk/package.json', text: pkg('@sdk/core', { 'web-push': '1' }) },
    ])
    if (sdk === null) throw new Error('fixture model')
    const result = systemModelOf([{ id: 'sdk', model: sdk }], null, 'mac-mini')
    if (!result.ok) throw new Error(result.error.code)
    expect(ArchitectureModel.safeParse(result.value).success).toBe(true)
    expect(result.value.parts.map((p) => p.id)).toEqual(['repo.sdk', 'dep.web-push'])
    expect(result.value.arrows.map((a) => `${a.from} > ${a.to}`)).toEqual(['repo.sdk > dep.web-push'])
  })

  it('makes a part ID the contract takes from a folder with spaces', () => {
    const spaced = modelOf([
      { path: 'package.json', text: pkg('spaced', {}) },
      { path: 'my web/package.json', text: pkg('@spaced/web', { 'react-dom': '1' }) },
    ])
    if (spaced === null) throw new Error('fixture model')
    const result = systemModelOf([{ id: 'spaced', model: spaced }], null, 'mac-mini')
    if (!result.ok) throw new Error(result.error.code)
    expect(ArchitectureModel.safeParse(result.value).success).toBe(true)
    expect(result.value.parts.map((p) => p.id)).toContain('spaced/my-web')
  })

  it('fails too-large when the repositories together pass the part cap', () => {
    const wide = (id: string): RepositoryModel => ({
      id,
      model: {
        view: 'component',
        parts: Array.from({ length: 101 }, (_, i) => ({
          id: `p${String(i)}`,
          name: `web${String(i)}/`,
          shape: 'webApp' as const,
          ours: true,
          typeLine: 'Web app',
        })),
        boundaries: [],
        arrows: [],
        stack: [],
      },
    })
    expect(systemModelOf([wide('one'), wide('two')], null, 'mac-mini')).toEqual({
      ok: false,
      error: { reason: 'failed', code: 'too-large' },
    })
  })

  it('cuts a long machine name so the boundary label stays in the cap, with the machine ID', () => {
    const result = run({ ...sampleFacts, machine: 'M'.repeat(200) })
    if (!result.ok) throw new Error(result.error.code)
    expect(ArchitectureModel.safeParse(result.value).success).toBe(true)
    expect(result.value.boundaries[0]?.label.endsWith(' (mac-mini)')).toBe(true)
  })

  it('names the boundary by the machine ID alone when the project has no facts', () => {
    const result = run(null)
    if (!result.ok) throw new Error(result.error.code)
    expect(result.value.boundaries[0]?.label).toBe('mac-mini')
    expect(result.value.parts.some((p) => p.id.startsWith('fact.'))).toBe(false)
  })
})
