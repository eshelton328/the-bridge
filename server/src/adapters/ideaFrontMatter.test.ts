import { describe, expect, it } from 'vitest'
import { withIdeaState } from './ideaFrontMatter.ts'

const at = '2026-11-29T18:00:00Z'
const record = (front: string[], eol = '\n') =>
  ['---', ...front, '---', '# Title', '', 'Body: state: open.', ''].join(eol)
const bom = String.fromCharCode(0xfeff)

describe('withIdeaState', () => {
  it('sets the state and updated lines and keeps every other byte', () => {
    const text = record(['id: x', 'type: idea', 'state: open', "updated: '2026-11-01T00:00:00Z'", 'tags:', '  - a'])
    expect(withIdeaState(text, 'parked', at)).toEqual({
      ok: true,
      before: 'open',
      text: record(['id: x', 'type: idea', 'state: parked', `updated: '${at}'`, 'tags:', '  - a']),
    })
  })

  it('adds the missing lines before the closing line, and an indented state is not the record state', () => {
    const text = record(['id: x', 'meta:', '  state: parked'])
    expect(withIdeaState(text, 'parked', at)).toEqual({
      ok: true,
      before: 'open',
      text: record(['id: x', 'meta:', '  state: parked', 'state: parked', `updated: '${at}'`]),
    })
  })

  it('keeps CRLF line ends and the quotes of updated', () => {
    const text = record(['id: x', 'state: "parked"', 'updated: "2026-11-01T00:00:00Z"'], '\r\n')
    const edit = withIdeaState(text, 'open', at)
    expect(edit).toEqual({
      ok: true,
      before: 'parked',
      text: record(['id: x', 'state: open', `updated: "${at}"`], '\r\n'),
    })
    expect(edit.ok && edit.text.replaceAll('\r\n', '').includes('\n')).toBe(false)
  })

  it('takes an unknown state as open', () => {
    expect(withIdeaState(record(['state: draft']), 'parked', at)).toMatchObject({ ok: true, before: 'open' })
  })

  it('refuses a file it cannot edit safely', () => {
    const refused = { ok: false, code: 'EBADDATA' }
    expect(withIdeaState(`${bom}${record(['id: x'])}`, 'parked', at)).toEqual(refused)
    expect(withIdeaState(` ${record(['id: x'])}`, 'parked', at)).toEqual(refused)
    expect(withIdeaState('---\nid: x\n# Title\n', 'parked', at)).toEqual(refused)
    expect(withIdeaState(record(['state: open', 'state: parked']), 'parked', at)).toEqual(refused)
    expect(withIdeaState(record(["updated: '1'", "updated: '2'"]), 'parked', at)).toEqual(refused)
  })

  it('refuses a state or updated value on more than its own line', () => {
    const refused = { ok: false, code: 'EBADDATA' }
    expect(withIdeaState(record(['state: |-', '  open']), 'parked', at)).toEqual(refused)
    expect(withIdeaState(record(['state: >-', '  parked']), 'open', at)).toEqual(refused)
    expect(withIdeaState(record(['state: open', '  more']), 'parked', at)).toEqual(refused)
    expect(withIdeaState(record(['updated:', "  '2026-11-01T00:00:00Z'"]), 'parked', at)).toEqual(refused)
  })
})
