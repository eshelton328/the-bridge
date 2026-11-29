import { describe, expect, it } from 'vitest'
import { modelLabel } from './modelLabel.ts'

describe('modelLabel', () => {
  it('writes model IDs as the app does', () => {
    expect(modelLabel('claude-opus-5-5')).toBe('Opus 5.5')
    expect(modelLabel('claude-fable-5-2[1m]')).toBe('Fable 5.2')
    expect(modelLabel('gpt-5.5-codex')).toBe('GPT-5.5-codex')
    expect(modelLabel('o9')).toBe('o9')
  })
})
