// Parses ANSI SGR terminal output (from herdr `pane.read --format ansi`) into
// lines of styled spans so the web terminal mirrors a real Herdr shell pane.
// Handles standard 16 colors, xterm 256-color, 24-bit truecolor, bold, dim,
// italic, underline, inverse, carriage-return line overwrites, and strips
// non-SGR escape sequences cleanly.

export type AnsiSpan = {
  readonly text: string
  readonly fg?: string | undefined
  readonly bg?: string | undefined
  readonly bold?: boolean | undefined
  readonly dim?: boolean | undefined
  readonly italic?: boolean | undefined
  readonly underline?: boolean | undefined
}

export type AnsiLine = readonly AnsiSpan[]

/** Standard 16 ANSI colors tuned for legibility on the dark terminal surface. */
const ansi16: readonly string[] = [
  '#1e293b', // 0 black
  '#f87171', // 1 red
  '#4ade80', // 2 green
  '#facc15', // 3 yellow
  '#60a5fa', // 4 blue
  '#c084fc', // 5 magenta
  '#22d3ee', // 6 cyan
  '#e2e8f0', // 7 white
  '#64748b', // 8 bright black (gray)
  '#fca5a5', // 9 bright red
  '#86efac', // 10 bright green
  '#fde047', // 11 bright yellow
  '#93c5fd', // 12 bright blue
  '#d8b4fe', // 13 bright magenta
  '#67e8f9', // 14 bright cyan
  '#f8fafc', // 15 bright white
]

function xterm256(n: number): string | undefined {
  if (!Number.isInteger(n) || n < 0 || n > 255) return undefined
  if (n < 16) return ansi16[n]
  if (n < 232) {
    const v = n - 16
    const r = Math.floor(v / 36)
    const g = Math.floor((v % 36) / 6)
    const b = v % 6
    const ch = (c: number) => (c === 0 ? 0 : 55 + c * 40)
    return `rgb(${String(ch(r))}, ${String(ch(g))}, ${String(ch(b))})`
  }
  const gray = 8 + (n - 232) * 10
  return `rgb(${String(gray)}, ${String(gray)}, ${String(gray)})`
}

type StyleState = {
  fg: string | undefined
  bg: string | undefined
  bold: boolean
  dim: boolean
  italic: boolean
  underline: boolean
  inverse: boolean
}

const emptyStyle = (): StyleState => ({
  fg: undefined,
  bg: undefined,
  bold: false,
  dim: false,
  italic: false,
  underline: false,
  inverse: false,
})

function applySgr(style: StyleState, rawParams: string): void {
  const parts = rawParams === '' ? [0] : rawParams.split(';').map((p) => (p === '' ? 0 : Number.parseInt(p, 10)))
  for (let i = 0; i < parts.length; i += 1) {
    const code = parts[i]
    if (code === undefined || Number.isNaN(code)) continue
    if (code === 0) {
      style.fg = undefined
      style.bg = undefined
      style.bold = false
      style.dim = false
      style.italic = false
      style.underline = false
      style.inverse = false
    } else if (code === 1) style.bold = true
    else if (code === 2) style.dim = true
    else if (code === 3) style.italic = true
    else if (code === 4) style.underline = true
    else if (code === 7) style.inverse = true
    else if (code === 22) {
      style.bold = false
      style.dim = false
    } else if (code === 23) style.italic = false
    else if (code === 24) style.underline = false
    else if (code === 27) style.inverse = false
    else if (code >= 30 && code <= 37) style.fg = ansi16[code - 30]
    else if (code === 39) style.fg = undefined
    else if (code >= 40 && code <= 47) style.bg = ansi16[code - 40]
    else if (code === 49) style.bg = undefined
    else if (code >= 90 && code <= 97) style.fg = ansi16[code - 90 + 8]
    else if (code >= 100 && code <= 107) style.bg = ansi16[code - 100 + 8]
    else if ((code === 38 || code === 48) && parts[i + 1] === 5 && parts[i + 2] !== undefined) {
      const color = xterm256(parts[i + 2] ?? -1)
      if (code === 38) style.fg = color
      else style.bg = color
      i += 2
    } else if (
      (code === 38 || code === 48) &&
      parts[i + 1] === 2 &&
      parts[i + 2] !== undefined &&
      parts[i + 3] !== undefined &&
      parts[i + 4] !== undefined
    ) {
      const r = Math.min(255, Math.max(0, parts[i + 2] ?? 0))
      const g = Math.min(255, Math.max(0, parts[i + 3] ?? 0))
      const b = Math.min(255, Math.max(0, parts[i + 4] ?? 0))
      const color = `rgb(${String(r)}, ${String(g)}, ${String(b)})`
      if (code === 38) style.fg = color
      else style.bg = color
      i += 4
    }
  }
}

const esc = String.fromCharCode(27)
/** Matches ANSI SGR sequences, other CSI sequences, OSC sequences, and 2-char escapes. */
const tokenRe = new RegExp(
  `${esc}(?:\\[([0-9;?]*)([A-Za-z])|\\][^\\x07${esc}]*(?:\\x07|${esc}\\\\)|[()][A-Za-z0-9]|[=>])`,
  'g',
)

function pushSpan(spans: AnsiSpan[], text: string, style: StyleState): void {
  if (text === '') return
  const fg = style.inverse ? (style.bg ?? '#0f172a') : style.fg
  const bg = style.inverse ? (style.fg ?? '#e2e8f0') : style.bg
  const prev = spans.at(-1)
  if (
    prev !== undefined &&
    prev.fg === fg &&
    prev.bg === bg &&
    (prev.bold ?? false) === style.bold &&
    (prev.dim ?? false) === style.dim &&
    (prev.italic ?? false) === style.italic &&
    (prev.underline ?? false) === style.underline
  ) {
    spans[spans.length - 1] = { ...prev, text: prev.text + text }
    return
  }
  spans.push({
    text,
    ...(fg === undefined ? {} : { fg }),
    ...(bg === undefined ? {} : { bg }),
    ...(style.bold ? { bold: true } : {}),
    ...(style.dim ? { dim: true } : {}),
    ...(style.italic ? { italic: true } : {}),
    ...(style.underline ? { underline: true } : {}),
  })
}

/** Parses ANSI terminal output into lines of styled spans, trimming trailing empty rows. */
export function parseAnsiLines(raw: string): AnsiLine[] {
  const normalized = raw.replace(/\r\n/g, '\n')
  const rawLines = normalized.split('\n')
  const style = emptyStyle()
  const lines: AnsiSpan[][] = []

  for (const rawLine of rawLines) {
    // Handle carriage-return line overwrites (e.g., spinner/progress updates): keep text after the last standalone \r.
    const line = rawLine.includes('\r') ? (rawLine.split('\r').pop() ?? '') : rawLine
    const spans: AnsiSpan[] = []
    let cursor = 0
    tokenRe.lastIndex = 0
    let match = tokenRe.exec(line)
    while (match !== null) {
      if (match.index > cursor) {
        pushSpan(spans, line.slice(cursor, match.index), style)
      }
      const params = match[1]
      const finalByte = match[2]
      if (finalByte === 'm' && params !== undefined) {
        applySgr(style, params)
      }
      cursor = match.index + match[0].length
      match = tokenRe.exec(line)
    }
    if (cursor < line.length) {
      pushSpan(spans, line.slice(cursor), style)
    }
    lines.push(spans)
  }

  // Drop trailing blank lines after the prompt/last visible output.
  while (lines.length > 1) {
    const last = lines.at(-1)
    if (last !== undefined && last.every((s) => s.text.trim() === '')) lines.pop()
    else break
  }
  return lines
}
