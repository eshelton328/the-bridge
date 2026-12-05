// Live shell terminal read and input schemas (`GET /api/chats/:chat/terminal`,
// `POST /api/chats/:chat/terminal/input`). Only shell panes (panes with no agent
// session) answer these routes; terminal text and input never go to a log.
import { z } from 'zod'
import { ChatId } from './ids.ts'

/** Maximum characters returned in one terminal snapshot read. */
export const maxTerminalChars = 128_000
/** Maximum literal text characters sent in one terminal input request. */
export const maxTerminalInputChars = 16_384
/** Maximum key presses sent in one terminal input request. */
export const maxTerminalKeys = 32

/** Allowlisted terminal key names forwarded to herdr `pane.send_input` / `pane.send_keys`. */
export const TerminalKey = z.enum([
  'enter',
  'tab',
  'esc',
  'backspace',
  'up',
  'down',
  'left',
  'right',
  'ctrl+c',
  'ctrl+d',
  'ctrl+l',
  'ctrl+z',
  'ctrl+a',
  'ctrl+e',
  'ctrl+u',
  'ctrl+w',
])
export type TerminalKey = z.infer<typeof TerminalKey>

/** Snapshot of a shell pane's recent ANSI terminal output. */
export const TerminalResponse = z.strictObject({
  chat: ChatId,
  text: z.string().max(maxTerminalChars),
  revision: z.number().int().nonnegative(),
  truncated: z.boolean(),
})
export type TerminalResponse = z.infer<typeof TerminalResponse>

/** Input sent to a live shell pane: literal text, allowlisted key presses, or both. */
export const TerminalInputRequest = z
  .strictObject({
    text: z.string().min(1).max(maxTerminalInputChars).optional(),
    keys: z.array(TerminalKey).min(1).max(maxTerminalKeys).optional(),
  })
  .refine((body) => body.text !== undefined || body.keys !== undefined, {
    message: 'send text or keys',
  })
export type TerminalInputRequest = z.infer<typeof TerminalInputRequest>
