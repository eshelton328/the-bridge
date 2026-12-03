// Live speech-to-text contract (ideas/speech-to-text.md).
// Every control message between the browser, the-bridge server and the local
// STT worker passes these schemas. Raw audio travels as binary 16 kHz mono
// signed 16-bit little-endian PCM frames.
import { z } from 'zod'

/** Maximum size in bytes of a single binary PCM audio chunk accepted over the WebSocket (64 KiB ≈ 2 s at 16 kHz). */
export const maxSttAudioChunkBytes = 65_536

/** Maximum text length of a single delta or final transcript frame. */
export const maxSttTextChars = 64_000

/** Minimum and maximum configurable streaming delay in milliseconds. */
export const minSttDelayMs = 80
export const maxSttDelayMs = 2400

/** Error codes the STT stream can report to the client; never includes transcript or audio content. */
export const SttErrorCode = z.enum([
  'unavailable',
  'busy',
  'bad-message',
  'audio-too-large',
  'worker-failed',
  'timeout',
])
export type SttErrorCode = z.infer<typeof SttErrorCode>

/** Response of GET /api/stt/status. */
export const SttStatusResponse = z
  .object({
    available: z.boolean(),
    model: z.string().min(1).max(200).nullable(),
  })
  .strict()
export type SttStatusResponse = z.infer<typeof SttStatusResponse>

/** JSON control messages sent from client to server over /api/stt/stream. */
export const SttClientMessage = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('start'),
      delayMs: z.number().int().min(minSttDelayMs).max(maxSttDelayMs).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('stop'),
    })
    .strict(),
])
export type SttClientMessage = z.infer<typeof SttClientMessage>

/** JSON event messages sent from server to client over /api/stt/stream. */
export const SttServerMessage = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('loading'),
    })
    .strict(),
  z
    .object({
      type: z.literal('ready'),
      model: z.string().min(1).max(200),
    })
    .strict(),
  z
    .object({
      type: z.literal('delta'),
      text: z.string().max(maxSttTextChars),
    })
    .strict(),
  z
    .object({
      type: z.literal('final'),
      text: z.string().max(maxSttTextChars),
    })
    .strict(),
  z
    .object({
      type: z.literal('error'),
      code: SttErrorCode,
      message: z.string().min(1).max(500),
    })
    .strict(),
])
export type SttServerMessage = z.infer<typeof SttServerMessage>
