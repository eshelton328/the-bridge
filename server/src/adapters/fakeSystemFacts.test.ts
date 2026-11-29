import { describe } from 'vitest'
import { createFakeSystemFacts } from './fakeSystemFacts.ts'
import { systemFactsContract } from './systemFactsContract.ts'

describe('fake System facts', () => {
  systemFactsContract((slug, facts) => {
    const fake = createFakeSystemFacts()
    fake.set(slug, facts)
    return Promise.resolve(fake)
  })
})
