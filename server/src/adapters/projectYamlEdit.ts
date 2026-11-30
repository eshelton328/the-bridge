// Updates `name`, `purpose` and `icon` in a project's `project.yaml` (f-008 increment four, R8), keeping every other
// line, list and comment intact. One-line scalars are JSON-quoted so colons, quotes or `#` never break YAML.
import type { ProjectIcon } from '@bridge/contract'

export type ProjectYamlEdit =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly code: 'EBADDATA' }

const bad = { ok: false, code: 'EBADDATA' } as const

/** Formats a single-line string as a safe double-quoted YAML scalar. */
const yamlString = (value: string) => JSON.stringify(value)

/**
 * Sets `name`, `purpose` and `icon` on `project.yaml`. Removes `icon:` when `icon` is null. Refuses duplicate keys
 * or multi-line block values (`|`, `>`, or indented continuation lines) as `EBADDATA`.
 */
export function withProjectDetails(
  text: string,
  details: { readonly name: string; readonly purpose: string; readonly icon: ProjectIcon | null },
): ProjectYamlEdit {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const endsWithNewline = text.endsWith(eol)
  const lines = (endsWithNewline ? text.slice(0, -eol.length) : text).split(eol)

  const findKey = (key: string) => lines.flatMap((line, i) => (line.startsWith(`${key}:`) ? [i] : []))
  const nameAt = findKey('name')
  const purposeAt = findKey('purpose')
  const iconAt = findKey('icon')
  if (nameAt.length > 1 || purposeAt.length > 1 || iconAt.length > 1) return bad

  for (const idx of [nameAt[0], purposeAt[0], iconAt[0]]) {
    if (idx === undefined) continue
    const rest = (lines[idx] ?? '').slice((lines[idx] ?? '').indexOf(':') + 1).trim()
    if (/^[|>]/.test(rest) || /^\s+/.test(lines[idx + 1] ?? '')) return bad
  }

  const next = [...lines]
  const nameLine = `name: ${yamlString(details.name)}`
  const purposeLine = `purpose: ${yamlString(details.purpose)}`

  if (nameAt[0] !== undefined) next[nameAt[0]] = nameLine
  else next.unshift(nameLine)

  // Recompute indices after potential insertion
  const purposeIdx = next.findIndex((line) => line.startsWith('purpose:'))
  if (purposeIdx >= 0) next[purposeIdx] = purposeLine
  else {
    const afterName = next.findIndex((line) => line.startsWith('name:'))
    next.splice(afterName + 1, 0, purposeLine)
  }

  const iconIdx = next.findIndex((line) => line.startsWith('icon:'))
  if (details.icon === null) {
    if (iconIdx >= 0) next.splice(iconIdx, 1)
  } else {
    const iconLine = `icon: ${yamlString(details.icon)}`
    if (iconIdx >= 0) next[iconIdx] = iconLine
    else {
      const afterPurpose = next.findIndex((line) => line.startsWith('purpose:'))
      next.splice(afterPurpose + 1, 0, iconLine)
    }
  }

  return { ok: true, text: next.join(eol) + (endsWithNewline ? eol : '\n') }
}
