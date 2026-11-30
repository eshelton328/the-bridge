import { describe, expect, it } from 'vitest'
import { answerLine, type HelperAnswer, maxClean, maxLine, parseCommand, readAnswer } from './protocol.ts'

const head = 'a'.repeat(40)

describe('parseCommand', () => {
  it('reads each command', () => {
    expect(parseCommand(`launch NCC-7 the-bridge ${head}`)).toEqual({
      kind: 'launch',
      issue: 'NCC-7',
      repo: 'the-bridge',
      head,
    })
    expect(parseCommand('stop NCC-7')).toEqual({ kind: 'stop', issue: 'NCC-7' })
    expect(parseCommand('stop all')).toEqual({ kind: 'stopAll' })
    expect(parseCommand('touch NCC-7')).toEqual({ kind: 'touch', issue: 'NCC-7' })
    expect(parseCommand('clean NCC-7 NCC-8')).toEqual({ kind: 'clean', issues: ['NCC-7', 'NCC-8'] })
    expect(parseCommand('clean')).toEqual({ kind: 'clean', issues: [] })
    expect(parseCommand('status')).toEqual({ kind: 'status' })
  })

  it.each([
    ['an empty line', ''],
    ['an unknown verb', 'start NCC-7'],
    ['two spaces', 'stop  NCC-7'],
    ['a trailing space', 'stop NCC-7 '],
    ['a tab', 'stop\tNCC-7'],
    ['a newline', 'stop NCC-7\nstop all'],
    ['a lower-case issue', 'stop ncc-7'],
    ['a short head', `launch NCC-7 the-bridge ${'a'.repeat(39)}`],
    ['an upper-case head', `launch NCC-7 the-bridge ${'A'.repeat(40)}`],
    ['a path as the repository', `launch NCC-7 ../the-bridge ${head}`],
    ['an option as the repository', `launch NCC-7 --upload-pack ${head}`],
    ['an extra part', `launch NCC-7 the-bridge ${head} x`],
    ['a missing part', 'launch NCC-7 the-bridge'],
    ['stop with two issues', 'stop NCC-7 NCC-8'],
    ['status with a part', 'status NCC-7'],
    ['an issue twice in clean', 'clean NCC-7 NCC-7'],
    ['a non-ASCII letter', 'stop NCC-7é'],
  ])('refuses %s', (_, line) => {
    expect(parseCommand(line)).toBeUndefined()
  })

  it('refuses a line over the limit and a clean of too many issues', () => {
    // 32-character issue IDs: 120 fit under the limit, 125 do not.
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `${'A'.repeat(26)}-${String(10_000 + i)}`)
    expect(parseCommand(`clean ${ids(120).join(' ')}`)).toEqual({ kind: 'clean', issues: ids(120) })
    expect(`clean ${ids(125).join(' ')}`.length).toBeGreaterThan(maxLine)
    expect(parseCommand(`clean ${ids(125).join(' ')}`)).toBeUndefined()
    const many = Array.from({ length: maxClean + 1 }, (_, i) => `NCC-${String(i + 1)}`)
    expect(parseCommand(`clean ${many.join(' ')}`)).toBeUndefined()
  })
})

describe('answers', () => {
  it('writes one line that reads back', () => {
    const answer: HelperAnswer = {
      ok: true,
      launches: [{ issue: 'NCC-7', repo: 'the-bridge', state: 'starting', url: null }],
    }
    const line = answerLine(answer)
    expect(line.endsWith('\n')).toBe(true)
    expect(line.slice(0, -1)).not.toContain('\n')
    expect(readAnswer(line)).toEqual({ ok: true, value: answer })
  })

  it('gives a fault as a code only', () => {
    expect(answerLine({ ok: false, fault: 'refused' })).toBe('{"ok":false,"fault":"refused"}\n')
    expect(readAnswer('{"ok":false,"fault":"refused","detail":"bad secret"}')).toEqual({ ok: false, error: 'badReply' })
  })

  it.each([
    ['text', 'not json'],
    ['an unknown fault', '{"ok":false,"fault":"secretWrong"}'],
    [
      'an http URL',
      '{"ok":true,"launches":[{"issue":"NCC-7","repo":"the-bridge","state":"running","url":"http://example.com"}]}',
    ],
    [
      'three launches',
      `{"ok":true,"launches":[${Array(3).fill('{"issue":"NCC-7","repo":"r","state":"running","url":null}').join(',')}]}`,
    ],
  ])('reads %s as badReply', (_, line) => {
    expect(readAnswer(line)).toEqual({ ok: false, error: 'badReply' })
  })
})
