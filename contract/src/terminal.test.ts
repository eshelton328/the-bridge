import { describe, expect, it } from 'vitest'
import { TerminalInputRequest, TerminalResponse, maxTerminalChars, maxTerminalInputChars } from './terminal.ts'

describe('terminal contract', () => {
  it('accepts a valid terminal snapshot and rejects over-limit text', () => {
    const valid = TerminalResponse.parse({
      chat: 'test-mac/term_1',
      text: '\x1b[32m➜\x1b[0m repo ',
      revision: 42,
      truncated: false,
    })
    expect(valid.revision).toBe(42)
    expect(
      TerminalResponse.safeParse({
        chat: 'test-mac/term_1',
        text: 'x'.repeat(maxTerminalChars + 1),
        revision: 1,
        truncated: false,
      }).success,
    ).toBe(false)
  })

  it('requires text or allowlisted keys in TerminalInputRequest', () => {
    expect(TerminalInputRequest.safeParse({}).success).toBe(false)
    expect(TerminalInputRequest.safeParse({ text: 'ls -la', keys: ['enter'] }).success).toBe(true)
    expect(TerminalInputRequest.safeParse({ keys: ['ctrl+c'] }).success).toBe(true)
    expect(TerminalInputRequest.safeParse({ keys: ['invalid-key'] }).success).toBe(false)
    expect(TerminalInputRequest.safeParse({ text: 'a'.repeat(maxTerminalInputChars + 1) }).success).toBe(false)
  })
})
