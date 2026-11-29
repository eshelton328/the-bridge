// The contract suite of the System facts port: run by the disk adapter's test
// and the fake's test. Each adapter gives a way to put a slug's facts in place.
import { ProjectSlug, type SystemFacts } from '@bridge/contract'
import { expect, it } from 'vitest'
import type { SystemFactsSource } from '../services/systemFacts.ts'

export const sampleFacts: SystemFacts = {
  machine: 'Mac',
  parts: [
    {
      id: 'device',
      name: 'iPhone and iPad',
      kind: 'device',
      line: 'Device · Safari',
      where: 'opens the web app',
      inside: false,
    },
    {
      id: 'proxy',
      name: 'Tailscale Serve',
      kind: 'service',
      line: 'Proxy · tailnet HTTPS',
      where: 'serves the web app',
      inside: true,
    },
  ],
  notes: { 'system.herdr': 'runs the chats in panes' },
  arrows: [
    { from: 'device', to: 'proxy', label: 'HTTPS on the tailnet' },
    { from: 'proxy', to: 'the-bridge/web', label: 'serves' },
  ],
}

type Setup = (slug: ProjectSlug, facts: SystemFacts | null | 'bad') => Promise<SystemFactsSource>

export function systemFactsContract(setup: Setup) {
  const slug = ProjectSlug.parse('ncc-1701')
  it('reads the facts the schema takes', async () => {
    const source = await setup(slug, sampleFacts)
    expect(await source.read(slug)).toEqual({ ok: true, value: sampleFacts })
  })
  it('gives null for a project with no facts file', async () => {
    const source = await setup(slug, null)
    expect(await source.read(slug)).toEqual({ ok: true, value: null })
  })
  it('makes a file the schema refuses bad-facts, never null', async () => {
    const source = await setup(slug, 'bad')
    expect(await source.read(slug)).toEqual({ ok: false, error: { reason: 'failed', code: 'bad-facts' } })
  })
}
