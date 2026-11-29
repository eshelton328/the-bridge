import { ArchitectureModel, type SystemFacts } from '@bridge/contract'
import { describe, expect, it } from 'vitest'
import { sampleFacts } from '../adapters/systemFactsContract.ts'
import { modelOf } from './architectureRules.ts'
import { systemModelOf } from './systemDiagram.ts'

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

  it('names the boundary by the machine ID alone when the project has no facts', () => {
    const result = run(null)
    if (!result.ok) throw new Error(result.error.code)
    expect(result.value.boundaries[0]?.label).toBe('mac-mini')
    expect(result.value.parts.some((p) => p.id.startsWith('fact.'))).toBe(false)
  })
})
