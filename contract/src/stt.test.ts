import { describe, expect, it } from 'vitest'
import { SttClientMessage, SttServerMessage, SttStatusResponse } from './stt.ts'

describe('stt contract', () => {
  it('accepts valid client control messages and rejects unknown fields or out-of-range delays', () => {
    expect(SttClientMessage.parse({ type: 'start', delayMs: 240 })).toEqual({ type: 'start', delayMs: 240 })
    expect(SttClientMessage.parse({ type: 'stop' })).toEqual({ type: 'stop' })
    expect(SttClientMessage.safeParse({ type: 'start', delayMs: 20 }).success).toBe(false)
    expect(SttClientMessage.safeParse({ type: 'start', extra: true }).success).toBe(false)
    expect(SttClientMessage.safeParse({ type: 'unknown' }).success).toBe(false)
  })

  it('accepts valid server messages and rejects malformed shapes', () => {
    expect(SttServerMessage.parse({ type: 'loading' })).toEqual({ type: 'loading' })
    expect(SttServerMessage.parse({ type: 'ready', model: 'voxtral-mini-4b-realtime-4bit' })).toEqual({
      type: 'ready',
      model: 'voxtral-mini-4b-realtime-4bit',
    })
    expect(SttServerMessage.parse({ type: 'delta', text: 'hello' })).toEqual({ type: 'delta', text: 'hello' })
    expect(SttServerMessage.parse({ type: 'final', text: 'Hello world.' })).toEqual({
      type: 'final',
      text: 'Hello world.',
    })
    expect(SttServerMessage.parse({ type: 'error', code: 'unavailable', message: 'speech worker is offline' })).toEqual(
      {
        type: 'error',
        code: 'unavailable',
        message: 'speech worker is offline',
      },
    )
    expect(SttServerMessage.safeParse({ type: 'error', code: 'other', message: 'bad' }).success).toBe(false)
    expect(SttServerMessage.safeParse({ type: 'ready', model: '' }).success).toBe(false)
  })

  it('validates status responses', () => {
    expect(SttStatusResponse.parse({ available: true, model: 'voxtral' })).toEqual({
      available: true,
      model: 'voxtral',
    })
    expect(SttStatusResponse.parse({ available: false, model: null })).toEqual({
      available: false,
      model: null,
    })
  })
})
