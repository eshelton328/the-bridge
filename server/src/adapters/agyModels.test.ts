import { beforeEach, describe, expect, it } from 'vitest'
import { clearAgyModelsCache, parseAgyModels, readAgyModels } from './agyModels.ts'

describe('agyModels', () => {
  beforeEach(() => {
    clearAgyModelsCache()
  })

  it('parses agy models output and strips spinner carriage returns and ANSI codes', () => {
    const raw = [
      '\r⠋ Fetching available models...\r⠙ Fetching available models...\rgemini-4-neon-high             Gemini 4 Neon (High)',
      '\x1b[32mgemini-4-carbon-high\x1b[0m           Gemini 4 Carbon (High)',
      'claude-opus-5-5-high           Claude Opus 5.5 (High)',
      '  --not-a-model                Ignored',
      '',
    ].join('\n')
    expect(parseAgyModels(raw)).toEqual([
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)' },
      { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
    ])
  })

  it('caches non-empty results and returns [] when the CLI fails', async () => {
    let calls = 0
    const first = await readAgyModels(async () => {
      calls += 1
      return 'gemini-4-neon-high  Gemini 4 Neon (High)\n'
    })
    const second = await readAgyModels(async () => {
      calls += 1
      return ''
    })
    expect(calls).toBe(1)
    expect(first).toEqual([{ id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' }])
    expect(second).toEqual(first)

    clearAgyModelsCache()
    const failed = await readAgyModels(() => Promise.reject(new Error('ENOENT')))
    expect(failed).toEqual([])
  })
})
