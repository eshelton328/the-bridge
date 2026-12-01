// The transcript of an Antigravity (`agy`) chat, from its conversation log file
// (`transcript_full.jsonl` or `transcript.jsonl`, one JSON object per line).
// Reads backwards from the end in 1 MiB parts up to 64 MiB, keeping only the
// owner's prompts, the assistant's reply text and each tool call's name and
// short target (toolTarget.ts): never thinking, a tool's raw arguments or a
// tool's result. Nothing here logs.
import { open } from 'node:fs/promises'
import {
  maxAttachments,
  maxEntryFileName,
  maxEntryText,
  maxNoteFrom,
  maxTranscriptEntries,
  type TranscriptEntry,
} from '@bridge/contract'
import { z } from 'zod'
import type { TranscriptPage, TranscriptRead } from '../services/agentPort.ts'
import { attachedLine } from '../services/uploads.ts'
import type { TranscriptOptions } from './claudeTranscript.ts'
import { toolLabel } from './toolLabel.ts'
import { toolTarget } from './toolTarget.ts'

const partBytes = 1024 * 1024
/** The most bytes read from one file; a longer file still gives its last entries, with `earlier`. */
const maxReadBytes = 64 * 1024 * 1024

const ToolCall = z.object({
  name: z.string().min(1),
  args: z.record(z.string(), z.unknown()).optional(),
})

const StepLine = z.object({
  step_index: z.number().int().nonnegative(),
  source: z.string().optional(),
  type: z.string(),
  status: z.string().optional(),
  content: z.string().optional(),
  tool_calls: z.array(ToolCall).optional(),
})

const textOf = (text: string) => {
  if (text.length <= maxEntryText) return { text, cut: false }
  const high = text.charCodeAt(maxEntryText - 1)
  return { text: text.slice(0, high >= 0xd800 && high <= 0xdbff ? maxEntryText - 1 : maxEntryText), cut: true }
}

const oneLine = (text: string, max: number) => {
  let clean = ''
  for (const ch of text) {
    const code = ch.charCodeAt(0)
    clean += code < 0x20 || (code >= 0x7f && code <= 0x9f) ? ' ' : ch
  }
  const flat = clean.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const high = flat.charCodeAt(max - 2)
  const end = high >= 0xd800 && high <= 0xdbff ? max - 2 : max - 1
  return `${flat.slice(0, end).trimEnd()}…`
}

const bodyOf = (text: string) => text.replace(/^(?:[ \t]*\n)+/, '').trimEnd()

/** Trailing system wrapper blocks that Antigravity appends to `USER_INPUT.content`. */
const trailingMeta = /(?:\s*<(ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)>[\s\S]*?<\/\1>)+\s*$/
/** Outer `<USER_REQUEST>...</USER_REQUEST>` wrapper around the owner's prompt text. */
const userRequestWrapper = /^\s*<USER_REQUEST>\r?\n?([\s\S]*)\r?\n?<\/USER_REQUEST>\s*$/
/** Cross-chat prompt wrapper (`<agent-prompt from="NAME">...</agent-prompt>`). */
const agentPrompt = /^<agent-prompt from="([A-Za-z0-9][A-Za-z0-9._-]{0,63})">([\s\S]*)<\/agent-prompt>$/

/** Extracts the owner's prompt from Antigravity's `USER_INPUT.content` wrappers. */
export function unwrapUserRequest(raw: string): string {
  const withoutMeta = raw.replace(trailingMeta, '')
  const wrapped = userRequestWrapper.exec(withoutMeta)
  return wrapped?.[1] === undefined ? withoutMeta : wrapped[1].replace(/\r?\n$/, '')
}

function agentPromptOf(id: string, raw: string): TranscriptEntry | undefined {
  const match = agentPrompt.exec(raw.trim())
  const inner = match?.[2]
  if (match === null || inner === undefined || inner.includes('</agent-prompt>')) return undefined
  const name = oneLine(match[1] ?? '', maxNoteFrom)
  const body = bodyOf(inner)
  if (name === '') return undefined
  return {
    type: 'note',
    id,
    kind: 'peer',
    text: `Message from ${name}`,
    ...(body !== '' && { message: { from: name, via: 'prompt', ...textOf(body) } }),
  }
}

function promptOf(raw: string, uploads: string | undefined): { text: string; files?: string[] } {
  const text = bodyOf(raw)
  const at = text.lastIndexOf(attachedLine)
  if (at < 0 || (at > 0 && !text.slice(0, at).endsWith('\n\n'))) return { text }
  const lines = text
    .slice(at + attachedLine.length)
    .split('\n')
    .slice(1)
  const inUploads = (l: string) => uploads !== undefined && l.startsWith(`- ${uploads}/`)
  if (lines.length === 0 || lines.length > maxAttachments || !lines.every(inUploads)) return { text }
  const files = lines.map((l) => (l.split('/').at(-1) ?? '').slice(0, maxEntryFileName))
  if (files.some((f) => f === '')) return { text }
  return { text: text.slice(0, at).trimEnd(), files }
}

/**
 * Antigravity encodes each tool call argument value as a JSON string (e.g. `"\"/path/to/file\""`).
 * Decodes JSON-encoded string values back to their underlying values without throwing.
 */
function decodeToolArgs(raw: Record<string, unknown> | undefined): Record<string, unknown> {
  if (raw === undefined) return {}
  const decoded: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') {
      try {
        decoded[key] = JSON.parse(value)
      } catch {
        decoded[key] = value
      }
    } else {
      decoded[key] = value
    }
  }
  return decoded
}

type ReverseState = {
  /** Whether a later USER_INPUT or PLANNER_RESPONSE has already been seen while scanning backwards. */
  hasLaterTurn: boolean
  /** Completed non-turn (tool result) steps seen after the current turn while scanning backwards. */
  completedResultsAfter: number
}

/** Converts one Antigravity transcript step into zero or more contract entries, updating reverse scan state. */
function entriesOf(value: unknown, options: TranscriptOptions, state: ReverseState): TranscriptEntry[] {
  const parsed = StepLine.safeParse(value)
  if (!parsed.success) return []
  const step = parsed.data
  if (step.type === 'USER_INPUT') {
    state.hasLaterTurn = true
    state.completedResultsAfter = 0
    if (step.source !== undefined && step.source !== 'USER_EXPLICIT') return []
    const unwrapped = unwrapUserRequest(step.content ?? '')
    const id = `agy:${String(step.step_index)}`
    const peer = agentPromptOf(id, unwrapped)
    if (peer !== undefined) return [peer]
    const prompt = promptOf(unwrapped, options.uploads)
    if (prompt.text === '' && prompt.files === undefined) return []
    return [{ type: 'user', id, ...textOf(prompt.text), ...(prompt.files && { files: prompt.files }) }]
  }
  if (step.type === 'PLANNER_RESPONSE') {
    const isLatestTurn = !state.hasLaterTurn
    const completedAfter = state.completedResultsAfter
    state.hasLaterTurn = true
    state.completedResultsAfter = 0
    const entries: TranscriptEntry[] = []
    if (step.content !== undefined && step.content.trim() !== '') {
      entries.push({ type: 'assistant', id: `agy:${String(step.step_index)}:text`, ...textOf(step.content) })
    }
    if (step.tool_calls !== undefined) {
      for (const [i, call] of step.tool_calls.entries()) {
        const input = decodeToolArgs(call.args)
        entries.push({
          type: 'tool',
          id: `agy:${String(step.step_index)}:tool:${String(i)}`,
          name: call.name.slice(0, 100),
          target: toolTarget(call.name, input, options),
          running: isLatestTurn && options.working && i >= completedAfter,
          ...toolLabel(call.name, input),
        })
      }
    }
    return entries
  }
  // Tool result step (e.g. GENERIC): count completed results for the latest PLANNER_RESPONSE's running state.
  if (!state.hasLaterTurn && step.status !== 'RUNNING' && step.status !== 'PENDING') {
    state.completedResultsAfter += 1
  }
  return []
}

/** The last entries of the Antigravity transcript at `path`; no entries when missing or unreadable. */
export async function readAgyTranscript(path: string, options: TranscriptOptions): Promise<TranscriptRead> {
  const read = await readAgyTranscriptPage(path, options, { limit: maxTranscriptEntries })
  return read === 'entryNotFound' ? { entries: [], earlier: false } : read
}

/**
 * One page of the Antigravity transcript at `path`: its last `page.limit` entries, or the last ones before
 * `page.before`, read backwards from EOF up to 64 MiB.
 */
export async function readAgyTranscriptPage(
  path: string,
  options: TranscriptOptions,
  page: TranscriptPage,
): Promise<TranscriptRead | 'entryNotFound'> {
  const { limit, before } = page
  const found: TranscriptEntry[] = [] // newest first
  let skip = before === undefined ? 0 : undefined
  const full = () => skip !== undefined && found.length - skip > limit
  const seen = new Set<string>()
  const state: ReverseState = { hasLaterTurn: false, completedResultsAfter: 0 }
  let handle
  try {
    handle = await open(path, 'r')
  } catch {
    return before === undefined ? { entries: [], earlier: false } : 'entryNotFound'
  }
  try {
    const { size } = await handle.stat()
    let end = size
    let carry = Buffer.alloc(0)
    const stopAt = Math.max(0, size - maxReadBytes)
    while (end > stopAt && !full()) {
      const start = Math.max(stopAt, end - partBytes)
      const part = Buffer.alloc(end - start)
      await handle.read(part, 0, part.length, start)
      const data = Buffer.concat([part, carry])
      const firstNewline = start > stopAt ? data.indexOf(10) : -1
      if (start > stopAt && firstNewline === -1) {
        carry = data
        end = start
        continue
      }
      carry = start > stopAt ? data.subarray(0, firstNewline) : Buffer.alloc(0)
      const lines = data
        .subarray(start > stopAt ? firstNewline + 1 : 0)
        .toString('utf8')
        .split('\n')
      for (const text of lines.reverse()) {
        if (text.trim() === '') continue
        let value: unknown
        try {
          value = JSON.parse(text)
        } catch {
          continue
        }
        for (const entry of entriesOf(value, options, state).reverse()) {
          if (seen.has(entry.id)) continue
          seen.add(entry.id)
          found.push(entry)
          if (entry.id === before) skip = found.length
        }
        if (full()) break
      }
      end = start
    }
    if (skip === undefined) return 'entryNotFound'
    const earlier = found.length - skip > limit || stopAt > 0
    return { entries: found.slice(skip, skip + limit).reverse(), earlier }
  } catch {
    return before === undefined ? { entries: [], earlier: false } : 'entryNotFound'
  } finally {
    await handle.close()
  }
}
