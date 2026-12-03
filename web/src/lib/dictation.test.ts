import { describe, expect, it } from 'vitest'
import { mergeDictatedText, sttSocketUrl } from './dictation.ts'

describe('dictation helpers', () => {
  it('merges dictated text onto existing draft with clean spacing', () => {
    expect(mergeDictatedText('', '  Hello world.')).toBe('Hello world.')
    expect(mergeDictatedText('Fix the bug', 'and run tests.')).toBe('Fix the bug and run tests.')
    expect(mergeDictatedText('Fix the bug ', 'and run tests.')).toBe('Fix the bug and run tests.')
    expect(mergeDictatedText('Line one\n', 'Line two.')).toBe('Line one\nLine two.')
    expect(mergeDictatedText('Keep me', '   ')).toBe('Keep me')
  })

  it('builds ws or wss URL matching page protocol', () => {
    expect(sttSocketUrl({ protocol: 'https:', host: 'bridge.example.com:5180' })).toBe(
      'wss://bridge.example.com:5180/api/stt/stream',
    )
    expect(sttSocketUrl({ protocol: 'http:', host: '127.0.0.1:5180' })).toBe('ws://127.0.0.1:5180/api/stt/stream')
  })
})
