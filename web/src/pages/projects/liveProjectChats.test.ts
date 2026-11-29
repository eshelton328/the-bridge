// The Chats panel's mapper (R7, NCC-198): the server's chats in, the panel's rows out, through the contract-checked fake.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeProjectsServer } from '../../lib/fakeProjectsServer.ts'
import { readProjectChats } from './liveProjects.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

const chat = (n: number, model: string | null, contextUsed: number | null) => ({
  ...{ id: `test-box/c${String(n)}`, kind: 'claude', title: `Sample chat ${String(n)}`, model, contextUsed },
  ...{ status: 'done', pane: `test-box/p${String(n)}`, workspace: { id: 'test-box/w1', label: 'alpha' } },
  tags: [
    { key: 'project', value: 'alpha' },
    { key: 'area', value: 'bridge' },
  ],
})

function withServer(chats: readonly unknown[]) {
  const projects = fakeProjectsServer(
    [{ slug: 'alpha', name: 'Alpha', purpose: 'Made up.', icon: null, pinned: false }],
    { chats: { alpha: chats } },
  )
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const answer = projects.handle(new URL(url, window.location.origin).pathname, init)
    if (answer === undefined) throw new TypeError(`no stub for ${url}`)
    return answer
  })
}

describe('readProjectChats', () => {
  it("gives each chat's model as the app writes it and its context used in percent", async () => {
    withServer([chat(1, 'claude-opus-5-5', 0.894), chat(2, 'gpt-5.5', 0.15)])
    const { rows } = await readProjectChats('alpha')
    expect(rows.map((r) => [r.model, r.context])).toEqual([
      ['Opus 5.5', 89],
      ['GPT-5.5', 15],
    ])
  })

  it('gives no model and no context where herdr gives none', async () => {
    withServer([chat(1, null, null)])
    const { rows } = await readProjectChats('alpha')
    expect(rows[0]).not.toHaveProperty('model')
    expect(rows[0]).not.toHaveProperty('context')
  })
})
