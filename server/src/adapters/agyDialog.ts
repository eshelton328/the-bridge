// A dialog on an Antigravity (`agy`) screen that hides the input box (R69, d-125),
// such as a command/tool permission prompt or a single-choice `ask_question` menu.
// Antigravity draws a heading (e.g. "Command") above a horizontal rule ("───…"),
// the explanation and question below it, numbered options with ">" (or "❯") on the
// currently focused row, and a keybinding/status footer at the bottom. Navigation
// uses ↑/↓ and Enter (via `dialogKeys`). Screen text never goes to a log (d-110).
import { createHash } from 'node:crypto'
import { type DialogOption, maxDialogChars, type PaneDialog } from '@bridge/contract'
import type { ScreenDialog } from './claudeDialog.ts'

const esc = String.fromCharCode(27)
const ansi = new RegExp(`${esc}(?:\\[[0-9;?]*[A-Za-z]|\\][^\\x07${esc}]*(?:\\x07|${esc}\\\\))`, 'g')
const edge = /^\s*(?:─{8,}|▔{8,})\s*$/
const option = /^\s*([>❯]\s+)?(\d)\.\s+(.+?)\s*$/
/** An option that asks for typed text: the page cannot type into a dialog, so it is never offered. */
const typed = /^(?:Type something\.?|Chat about this|Other\.{0,3}|Other\s*\(.*\))$/i
/** A checkbox option of a multi-select dialog, where Enter toggles rather than submits. */
const checkbox = /^\[[ ✔✓x×]\]/
/** Antigravity TUI footer/status bar lines that sit below a dialog and are not part of its prompt. */
const footerStatus =
  /^\s*(?:esc to cancel|\? for shortcuts|ctrl\+c to cancel)\b|\b(?:auto|plan|accept-edits)\s+·\s+.+·\s+(?:low|medium|high|xhigh|max)\s*$/i
const footerHint = /^\s*(?:↑\/↓\s+\S|←\/→\s+\S|enter\s+to\s+(?:select|confirm|submit)\b|space\s+to\s+toggle\b)/i

const trimmed = (lines: readonly string[]) => {
  const from = lines.findIndex((line) => line.trim() !== '')
  const to = lines.findLastIndex((line) => line.trim() !== '')
  return from < 0 ? [] : lines.slice(from, to + 1)
}

/**
 * True when an Antigravity screen shows its normal chat input box (two horizontal rules near the bottom
 * framing a `>` prompt line, with only the status bar below the bottom rule).
 */
export function agyHasInputBox(lines: readonly string[]): boolean {
  const rules = lines.flatMap((line, at) => (edge.test(line) ? [at] : []))
  const top = rules.at(-2)
  const bottom = rules.at(-1)
  if (top === undefined || bottom === undefined) return false
  const below = lines.slice(bottom + 1).filter((line) => line.trim() !== '')
  if (below.length > 2) return false
  const box = lines.slice(top + 1, bottom)
  const first = box.find((line) => line.trim() !== '')
  if (first === undefined) return false
  // A numbered option "> 1. ..." is a dialog, never the chat prompt box.
  if (/^\s*[>❯]\s+\d\.\s/.test(first)) return false
  return /^\s*[>❯](?:\s|$)/.test(first)
}

/** Strips trailing Antigravity TUI hint and status bar lines so they never pollute dialog text or destabilize its ID. */
function stripFooter(lines: readonly string[]): string[] {
  let end = lines.length
  while (end > 0) {
    const line = lines[end - 1] ?? ''
    if (line.trim() === '' || footerStatus.test(line) || footerHint.test(line)) end -= 1
    else break
  }
  return lines.slice(0, end)
}

/**
 * Reads a short heading immediately above the dialog's top rule (e.g. `Command` above `────…`),
 * returning undefined when the line above looks like transcript output rather than a dialog title.
 */
function titleAboveEdge(lines: readonly string[], top: number): string | undefined {
  if (top <= 0) return undefined
  const above = (lines[top - 1] ?? '').trim()
  if (above === '' || above.length > 80 || edge.test(above)) return undefined
  if (/^[●○▸…>❯]/.test(above)) return undefined
  if (top >= 2 && (lines[top - 2] ?? '').trim() !== '') return undefined
  return above
}

/**
 * The dialog on an Antigravity screen read with format "ansi" or "text"; null when the screen shows
 * the normal input box or no dialog text. `options` is set only for a single-choice numbered menu
 * starting at 1 with exactly one focused item; otherwise only `raw` is returned for read-only display.
 */
export function agyDialogOf(screen: string): ScreenDialog | null {
  const rawLines = screen
    .replace(ansi, '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
  if (agyHasInputBox(rawLines)) return null
  const lines = stripFooter(rawLines)
  const marked = lines.findLastIndex((line) => /^\s*[>❯]\s+\d\.\s+/.test(line))
  const first = lines.findLastIndex((line, at) => at <= marked && /^\s*(?:[>❯]\s+)?1\.\s+/.test(line))
  const after = (at: number) => lines.slice(at + 1).find((line) => line.trim() !== '') ?? ''
  const inner = lines.every((line, at) => at <= first || !edge.test(line) || option.test(after(at)))
  const mark = marked >= 0 && first >= 0 && inner ? marked : -1
  const top = lines.findLastIndex((line, at) => edge.test(line) && (mark < 0 || at < first))
  const aboveTitle = top >= 0 ? titleAboveEdge(lines, top) : undefined
  const part = trimmed(lines.slice(top + 1).filter((line) => !edge.test(line)))
  const text = (aboveTitle === undefined ? part : [aboveTitle, ...part]).join('\n')
  if (text === '') return null
  const id = createHash('sha256').update(text).digest('hex').slice(0, 32)
  const raw = text.slice(0, maxDialogChars)
  if (mark < 0) {
    return {
      dialog: { id, raw, ...(aboveTitle === undefined ? {} : { title: aboveTitle.slice(0, 500) }) },
      picked: undefined,
    }
  }
  const items: { n: number; label: string; detail: string[]; picked: boolean }[] = []
  const head: string[] = []
  for (const line of part) {
    const found = option.exec(line)
    const last = items.at(-1)
    if (found !== null) {
      items.push({ n: Number(found[2]), label: found[3] ?? '', detail: [], picked: found[1] !== undefined })
    } else if (last === undefined) {
      head.push(line)
    } else if (/^ {4,}\S/.test(line) && !footerHint.test(line) && !line.trim().startsWith('Submit')) {
      last.detail.push(line.trim())
    } else if (line.trim() === 'Submit') {
      last.label = '[ ]'
    }
  }
  const cleanHead = trimmed(head)
  const title = aboveTitle ?? (cleanHead[0] ?? '').trim().replace(/^[\s←☐☒✔]+|[\s→]+$/g, '')
  const bodyLines = aboveTitle === undefined ? trimmed(cleanHead.slice(1)) : cleanHead
  const shown = {
    id,
    raw,
    ...(title === '' ? {} : { title: title.slice(0, 500) }),
    ...(bodyLines.length === 0 ? {} : { body: bodyLines.join('\n').slice(0, maxDialogChars) }),
  }
  const picked = items.filter((item) => item.picked)
  const single =
    picked.length === 1 &&
    items.every((item, at) => item.n === at + 1 && !checkbox.test(item.label)) &&
    !title.includes('✔ Submit')
  const options: DialogOption[] = items
    .filter((item) => !typed.test(item.label))
    .map((item) => {
      const said = item.detail.join(' ')
      const detail = said.toLowerCase() === item.label.trim().toLowerCase() ? '' : said.slice(0, 500)
      return { n: item.n, label: item.label.slice(0, 500), ...(detail === '' ? {} : { detail }) }
    })
  return single && options.length > 0
    ? { dialog: { ...shown, options }, picked: picked[0]?.n }
    : { dialog: shown, picked: undefined }
}
