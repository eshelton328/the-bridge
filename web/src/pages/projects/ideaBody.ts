// An idea record's text, split for its page (d-135, D09): the list under its
// "## Open questions" heading shows in its own panel, and the rest stays the
// page's text. A section that holds more than a list stays in the text, so no
// line is ever hidden. A heading inside a fenced code block is code, not a
// heading, and the lines outside the section stay as they were.

/** The text less its Open questions list, and the list's items, each as one line of Markdown. */
export type IdeaBody = { text: string; questions: string[] }

const questionsHeading = /^##[ \t]+open questions[ \t]*$/i
const nextHeading = /^#{1,2}[ \t]/
const item = /^[-*+][ \t]+(\S.*)$/
const continued = /^[ \t]+(\S.*)$/
const fence = /^ {0,3}(`{3,}|~{3,})/

/** For each line, whether it is inside a fenced code block or is one of its fences. */
function fenced(lines: readonly string[]): boolean[] {
  let open: string | undefined
  return lines.map((line) => {
    const mark = fence.exec(line)?.[1]
    if (open === undefined) {
      if (mark !== undefined) open = mark
      return mark !== undefined
    }
    if (mark?.startsWith(open.slice(0, 1)) === true && mark.length >= open.length) open = undefined
    return true
  })
}

/** The list's items, or none when the section holds anything but a list. */
function itemsOf(section: readonly string[]): string[] {
  const questions: string[] = []
  for (const line of section) {
    if (line.trim() === '') continue
    const first = item.exec(line)?.[1]
    const more = continued.exec(line)?.[1]
    const last = questions.pop()
    if (first !== undefined) {
      if (last !== undefined) questions.push(last)
      questions.push(first.trim())
    } else if (more !== undefined && last !== undefined) questions.push(`${last} ${more.trim()}`)
    else return []
  }
  return questions
}

/** Splits `text` at its first "## Open questions" heading; with none, or a section that is not only a list, it is all text. */
export function splitIdeaBody(text: string): IdeaBody {
  const lines = text.split('\n')
  const code = fenced(lines)
  const start = lines.findIndex((l, i) => code[i] !== true && questionsHeading.test(l.trim()))
  if (start < 0) return { text, questions: [] }
  const after = lines.findIndex((l, i) => i > start && code[i] !== true && nextHeading.test(l))
  const end = after < 0 ? lines.length : after
  if (code.slice(start, end).includes(true)) return { text, questions: [] }
  const questions = itemsOf(lines.slice(start + 1, end))
  if (questions.length === 0) return { text, questions: [] }
  const before = lines.slice(0, start)
  while (before.length > 0 && before.at(-1)?.trim() === '') before.pop()
  const rest = lines.slice(end)
  const joined = [...before, ...(before.length > 0 && rest.length > 0 ? [''] : []), ...rest].join('\n')
  return { text: joined.trimEnd() === '' ? '' : `${joined.trimEnd()}\n`, questions }
}
