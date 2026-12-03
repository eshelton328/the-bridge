// Live speech-to-text service port (ideas/speech-to-text.md).
// Routes call this port; adapters fill it with the local MLX worker or a fake in tests.
import type { SttClientMessage, SttServerMessage, SttStatusResponse } from '@bridge/contract'

/** One open streaming dictation session between a client and the STT engine. */
export type SttSession = {
  /** Forward a 16 kHz mono Int16 little-endian PCM chunk. */
  readonly sendAudio: (pcm: Uint8Array) => void
  /** Forward a validated control message (`start` or `stop`). */
  readonly sendControl: (message: SttClientMessage) => void
  /** Tear down the session immediately (client disconnected or aborted). */
  readonly close: () => void
}

/** Callbacks the STT port calls as transcription events arrive. */
export type SttSessionHandlers = {
  readonly onMessage: (message: SttServerMessage) => void
  readonly onClose: () => void
}

/** Port for live streaming speech-to-text. */
export type SttPort = {
  /** Whether a worker is configured or reachable, and which model it runs. */
  readonly status: () => Promise<SttStatusResponse>
  /** Open one live streaming dictation session. */
  readonly openSession: (handlers: SttSessionHandlers) => Promise<SttSession>
  /** Stop any managed child worker on server shutdown. */
  readonly shutdown?: (() => void) | undefined
}

/** Fallback port when no local STT worker is configured. */
export const noStt: SttPort = {
  status: () => Promise.resolve({ available: false, model: null }),
  openSession: (handlers) => {
    handlers.onMessage({
      type: 'error',
      code: 'unavailable',
      message: 'speech to text is not configured on this server',
    })
    handlers.onClose()
    return Promise.resolve({
      sendAudio: () => undefined,
      sendControl: () => undefined,
      close: () => undefined,
    })
  },
}
