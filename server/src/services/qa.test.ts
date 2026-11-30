import { describe, expect, it } from 'vitest'
import { createFakeLinear } from '../adapters/fakeLinear.ts'
import { contractQueues } from '../adapters/linearPortContract.ts'
import { kept } from './qa.ts'

describe('kept', () => {
  it('keeps a Queue read 30 s, so a second read makes no new Linear call', async () => {
    const linear = createFakeLinear({}, contractQueues)
    let at = 0
    const source = kept(linear, () => new Date(at))
    await source.queue('NCC', ['NCC-1', 'NCC-2'])
    at = 29_999
    await source.queue('NCC', ['NCC-2', 'NCC-1'])
    expect(linear.reads()).toBe(1)
  })
})
