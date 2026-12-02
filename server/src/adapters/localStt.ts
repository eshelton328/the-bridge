// Local STT adapter: connects to a running worker URL or lazily spawns
// `server/stt/worker.py` with the local Python MLX venv on first dictation.
// Never logs audio or transcript text (d-115).
import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { z } from 'zod'
import { type SttClientMessage, SttServerMessage, type SttStatusResponse } from '@bridge/contract'
import WebSocket from 'ws'
import type { Logger } from '../logger.ts'
import type { SttPort, SttSession, SttSessionHandlers } from '../services/stt.ts'

const HealthBody = z
  .object({
    ok: z.boolean(),
    model: z.string().min(1).max(200),
  })
  .passthrough()

export type LocalSttOptions = {
  /** Explicit external worker WebSocket URL (e.g. ws://127.0.0.1:5182/v1/stt). When set, no child is spawned. */
  readonly url?: string | null | undefined
  /** Path to the Python interpreter with mlx-audio installed (e.g. engine/_local/venvs/stt/bin/python). */
  readonly python?: string | null | undefined
  /** Path to server/stt/worker.py. */
  readonly script: string
  /** Loopback port for the managed worker when spawning on demand. */
  readonly port: number
  /** Model ID passed to the managed worker. */
  readonly model: string
  /** Idle unload timeout in seconds passed to the managed worker. */
  readonly idleSeconds?: number | undefined
  readonly env: NodeJS.ProcessEnv
  readonly log: Logger
}

const workerStartTimeoutMs = 15_000
const healthPollMs = 150

function healthUrlOf(wsUrl: string): string {
  const parsed = new URL(wsUrl)
  parsed.protocol = parsed.protocol === 'wss:' ? 'https:' : 'http:'
  parsed.pathname = '/health'
  parsed.search = ''
  return parsed.toString()
}

async function readHealth(url: string): Promise<{ ok: true; model: string } | { ok: false }> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) })
    if (!res.ok) return { ok: false }
    const parsed = HealthBody.safeParse(await res.json())
    if (!parsed.success || !parsed.data.ok) return { ok: false }
    return { ok: true, model: parsed.data.model }
  } catch {
    return { ok: false }
  }
}

export function createLocalStt(options: LocalSttOptions): SttPort {
  const { url, python, script, port, model, idleSeconds = 900, env, log } = options
  const externalUrl = url ?? null
  const wsUrl = externalUrl ?? `ws://127.0.0.1:${String(port)}/v1/stt`
  const healthUrl = healthUrlOf(wsUrl)

  let child: ChildProcess | null = null
  let starting: Promise<boolean> | null = null

  const canSpawn = () => externalUrl === null && python != null && existsSync(python) && existsSync(script)

  const ensureRunning = async (): Promise<boolean> => {
    const up = await readHealth(healthUrl)
    if (up.ok) return true
    if (!canSpawn() || python == null) return false
    if (starting !== null) return starting

    starting = (async () => {
      try {
        const proc = spawn(
          python,
          [
            script,
            '--host',
            '127.0.0.1',
            '--port',
            String(port),
            '--model',
            model,
            '--idle-seconds',
            String(idleSeconds),
          ],
          {
            env,
            stdio: ['ignore', 'ignore', 'pipe'],
          },
        )
        child = proc
        proc.on('exit', (code) => {
          if (child === proc) child = null
          if (code !== null && code !== 0) {
            log.warn('stt worker failed', { code })
          }
        })
        proc.on('error', () => {
          if (child === proc) child = null
          log.warn('stt worker failed', { reason: 'spawn-error' })
        })
        log.info('stt worker started', { port })

        const deadline = Date.now() + workerStartTimeoutMs
        while (Date.now() < deadline) {
          if (child !== proc) return false
          const check = await readHealth(healthUrl)
          if (check.ok) return true
          await new Promise((resolve) => setTimeout(resolve, healthPollMs))
        }
        log.warn('stt worker failed', { reason: 'start-timeout' })
        return false
      } finally {
        starting = null
      }
    })()

    return starting
  }

  const status = async (): Promise<SttStatusResponse> => {
    const check = await readHealth(healthUrl)
    if (check.ok) return { available: true, model: check.model }
    if (canSpawn()) return { available: true, model }
    return { available: false, model: null }
  }

  const openSession = async (handlers: SttSessionHandlers): Promise<SttSession> => {
    const ready = await ensureRunning()
    if (!ready) {
      handlers.onMessage({
        type: 'error',
        code: 'unavailable',
        message: 'speech worker is not running on this machine',
      })
      handlers.onClose()
      return {
        sendAudio: () => undefined,
        sendControl: () => undefined,
        close: () => undefined,
      }
    }

    const upstream = new WebSocket(wsUrl)
    const pendingAudio: Uint8Array[] = []
    const pendingControls: SttClientMessage[] = []
    let open = false
    let closed = false

    const finish = () => {
      if (closed) return
      closed = true
      handlers.onClose()
    }

    upstream.on('open', () => {
      open = true
      for (const ctrl of pendingControls.splice(0)) {
        upstream.send(JSON.stringify(ctrl))
      }
      for (const pcm of pendingAudio.splice(0)) {
        upstream.send(pcm, { binary: true })
      }
    })

    upstream.on('message', (data, isBinary) => {
      if (isBinary || closed) return
      const text = typeof data === 'string' ? data : Buffer.isBuffer(data) ? data.toString('utf8') : String(data)
      let raw: unknown
      try {
        raw = JSON.parse(text)
      } catch {
        handlers.onMessage({
          type: 'error',
          code: 'worker-failed',
          message: 'speech worker returned invalid data',
        })
        upstream.close()
        return
      }
      const parsed = SttServerMessage.safeParse(raw)
      if (!parsed.success) {
        handlers.onMessage({
          type: 'error',
          code: 'worker-failed',
          message: 'speech worker returned an unexpected event',
        })
        upstream.close()
        return
      }
      handlers.onMessage(parsed.data)
    })

    upstream.on('error', () => {
      if (closed) return
      log.warn('stt session failed', { reason: 'upstream-error' })
      handlers.onMessage({
        type: 'error',
        code: 'unavailable',
        message: 'lost connection to speech worker',
      })
      finish()
    })

    upstream.on('close', () => {
      finish()
    })

    return {
      sendAudio: (pcm) => {
        if (closed) return
        if (!open) {
          if (pendingAudio.length < 256) pendingAudio.push(pcm)
          return
        }
        if (upstream.readyState === WebSocket.OPEN) {
          upstream.send(pcm, { binary: true })
        }
      },
      sendControl: (message) => {
        if (closed) return
        if (!open) {
          pendingControls.push(message)
          return
        }
        if (upstream.readyState === WebSocket.OPEN) {
          upstream.send(JSON.stringify(message))
        }
      },
      close: () => {
        if (closed) return
        closed = true
        if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
          upstream.close()
        }
      },
    }
  }

  const shutdown = () => {
    if (child !== null) {
      child.kill('SIGTERM')
      child = null
    }
  }

  return { status, openSession, shutdown }
}
