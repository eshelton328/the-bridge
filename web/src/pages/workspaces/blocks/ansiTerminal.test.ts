import { describe, expect, it } from 'vitest'
import { parseAnsiLines } from './ansiTerminal.ts'

describe('parseAnsiLines', () => {
  it('parses oh-my-zsh 256-color ANSI output with bold and underline spans', () => {
    const raw =
      '\u001b[0m\u001b[1m\u001b[38;5;2m➜  \u001b[0m\u001b[1m\u001b[38;5;6mncc-1701\u001b[0m \u001b[4mfile.txt\u001b[0m\r\n'
    const lines = parseAnsiLines(raw)
    expect(lines).toEqual([
      [
        { text: '➜  ', fg: '#4ade80', bold: true },
        { text: 'ncc-1701', fg: '#22d3ee', bold: true },
        { text: ' ' },
        { text: 'file.txt', underline: true },
      ],
    ])
  })

  it('strips non-SGR escapes, handles carriage return overwrites, and supports truecolor', () => {
    const raw = '\u001b]0;zsh\u0007old\r\u001b[38;2;255;100;0mnew\u001b[0m\n\n'
    const lines = parseAnsiLines(raw)
    expect(lines).toEqual([[{ text: 'new', fg: 'rgb(255, 100, 0)' }]])
  })
})
