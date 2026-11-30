// The front matter edit of Park and Reopen (f-008 increment four, R17): it sets an idea record's top-level `state`
// and `updated` lines and keeps every other byte, the file's line ends (CRLF too) and the quotes of `updated`. A
// missing line goes in just before the closing `---`. A file that does not start with `---` at byte 0, has no
// closing `---`, has two top-level `state:` or `updated:` lines, or gives either one a block or multi-line value
// (`state: |-`, or an indented line under it) is EBADDATA, so the caller writes nothing.
import { IdeaState, type IdeaStateRequest } from '@bridge/contract'

export type StateEdit =
  | { readonly ok: true; readonly text: string; readonly before: IdeaState }
  | { readonly ok: false; readonly code: 'EBADDATA' }

const bad = { ok: false, code: 'EBADDATA' } as const

/** The text after a `key:` line's colon, without its quotes. */
const valueOf = (line: string) =>
  line
    .slice(line.indexOf(':') + 1)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')

/**
 * The record's text with `state` and `updated` set, and its state before; the state of a record with no or an
 * unknown `state` is open, as the reads take it.
 */
export function withIdeaState(text: string, state: IdeaStateRequest['state'], updated: string): StateEdit {
  const eol = text.startsWith('---\r\n') ? '\r\n' : '\n'
  if (!text.startsWith(`---${eol}`)) return bad
  const lines = text.split(eol)
  const end = lines.indexOf('---', 1)
  if (end < 0) return bad
  // Top-level lines only: an indented `state:` belongs to another key.
  const at = (key: string) => lines.slice(1, end).flatMap((line, i) => (line.startsWith(`${key}:`) ? [i + 1] : []))
  const states = at('state')
  const updates = at('updated')
  if (states.length > 1 || updates.length > 1) return bad
  const [stateAt] = states
  const [updatedAt] = updates
  // A value on more than its own line: one-line edits would leave a part of it, which the reads join to the new value.
  for (const line of [stateAt, updatedAt]) {
    if (line === undefined) continue
    const value = valueOf(lines[line] ?? '')
    if (value === '' || /^[|>]/.test(value) || /^\s/.test(lines[line + 1] ?? '')) return bad
  }
  const old = IdeaState.safeParse(stateAt === undefined ? '' : valueOf(lines[stateAt] ?? ''))
  const quote = updatedAt === undefined ? "'" : (/^updated:\s*(['"])/.exec(lines[updatedAt] ?? '')?.[1] ?? '')
  const next = [...lines]
  const added: string[] = []
  if (stateAt === undefined) added.push(`state: ${state}`)
  else next[stateAt] = `state: ${state}`
  if (updatedAt === undefined) added.push(`updated: '${updated}'`)
  else next[updatedAt] = `updated: ${quote}${updated}${quote}`
  next.splice(end, 0, ...added)
  return { ok: true, text: next.join(eol), before: old.success ? old.data : 'open' }
}
