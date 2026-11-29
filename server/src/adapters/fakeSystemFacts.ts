// The fake of the System facts port: the facts of each slug, as a test sets them.
import type { ProjectSlug, SystemFacts } from '@bridge/contract'
import { err, ok } from '@bridge/shared'
import type { SystemFactsSource } from '../services/systemFacts.ts'

export type FakeSystemFacts = SystemFactsSource & {
  set(slug: ProjectSlug, facts: SystemFacts | null | 'bad'): void
}

export function createFakeSystemFacts(): FakeSystemFacts {
  const facts = new Map<ProjectSlug, SystemFacts | null | 'bad'>()
  return {
    set: (slug, value) => void facts.set(slug, value),
    read(slug) {
      const value = facts.get(slug) ?? null
      return Promise.resolve(value === 'bad' ? err({ reason: 'failed', code: 'bad-facts' }) : ok(value))
    },
  }
}
