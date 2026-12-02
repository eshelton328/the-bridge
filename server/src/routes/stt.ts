// Live speech-to-text routes: GET /api/stt/status and UPGRADE /api/stt/stream.
// Auth uses the same `access()` check as HTTP routes. No audio bytes or
// transcribed text ever reach logs (d-115).
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { maxSttAudioChunkBytes, SttClientMessage, type SttServerMessage, SttStatusResponse } from '@bridge/contract'
import { Hono } from 'hono'
import { type RawData, WebSocket, WebSocketServer } from 'ws'
import { access } from '../auth.ts'
import type { AppEnv } from '../errors.ts'
import type { Logger } from '../logger.ts'
import type { SttPort, SttSession } from '../services/stt.ts'

export const sttStreamPath = '/api/stt/stream'

export function sttRoutes(stt: SttPort) {
  return new Hono<AppEnv>().get('/status', async (c) => {
    const status = await stt.status()
    return c.json(SttStatusResponse.parse(status), 200)
  })
}

export type UpgradeableServer = {
  readonly on: (event: 'upgrade', listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void) => unknown
}

export type AttachSttOptions = {
  readonly stt: SttPort
  readonly owner: string
  readonly log: Logger
}

function headerOf(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()]
  if (Array.isArray(value)) return value[0]
  return value
}

function rawDataToUint8(data: RawData): Uint8Array {
  if (Buffer.isBuffer(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  if (Array.isArray(data)) {
    const joined = Buffer.concat(data)
    return new Uint8Array(joined.buffer, joined.byteOffset, joined.byteLength)
  }
  return new Uint8Array(data)
}

function rawDataToText(data: RawData): string {
  if (typeof data === 'string') return data
  if (Buffer.isBuffer(data)) return data.toString('utf8')
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8')
  return Buffer.from(data).toString('utf8')
}

function rejectUpgrade(socket: Duplex, status: number, text: string) {
  socket.write(`HTTP/1.1 ${String(status)} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
  socket.destroy()
}

/** Attaches the `/api/stt/stream` WebSocket upgrade handler to the Node HTTP server. */
export function attachSttWebSocket(server: UpgradeableServer, { stt, owner, log }: AttachSttOptions) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: maxSttAudioChunkBytes + 4096 })

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    if (pathname !== sttStreamPath) {
      rejectUpgrade(socket, 404, 'Not Found')
      return
    }
    const allowed = access((name) => headerOf(req, name), owner)
    if (!allowed.ok) {
      log.warn('request refused', { path: sttStreamPath, reason: allowed.reason })
      rejectUpgrade(socket, 403, 'Forbidden')
      return
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      void handleClientSocket(ws, stt, log)
    })
  })

  return {
    close: () => {
      wss.close()
    },
  }
}

async function handleClientSocket(ws: WebSocket, stt: SttPort, log: Logger) {
  const startedAt = performance.now()
  let audioBytes = 0
  let closed = false

  const send = (message: SttServerMessage) => {
    if (closed || ws.readyState !== WebSocket.OPEN) return
    ws.send(JSON.stringify(message))
  }

  log.info('stt session started')

  // Queue frames received while openSession() is still resolving (e.g., during lazy worker start).
  const earlyAudio: Uint8Array[] = []
  const earlyControls: SttClientMessage[] = []
  let session: SttSession | null = null

  const onClientMessage = (data: RawData, isBinary: boolean) => {
    if (closed) return
    if (isBinary) {
      const pcm = rawDataToUint8(data)
      if (pcm.byteLength > maxSttAudioChunkBytes) {
        send({ type: 'error', code: 'audio-too-large', message: 'audio chunk exceeds limit' })
        ws.close(1009)
        return
      }
      audioBytes += pcm.byteLength
      if (session !== null) session.sendAudio(pcm)
      else if (earlyAudio.length < 256) earlyAudio.push(pcm)
      return
    }

    let raw: unknown
    try {
      raw = JSON.parse(rawDataToText(data))
    } catch {
      send({ type: 'error', code: 'bad-message', message: 'malformed JSON control message' })
      ws.close(1003)
      return
    }
    const parsed = SttClientMessage.safeParse(raw)
    if (!parsed.success) {
      send({ type: 'error', code: 'bad-message', message: 'invalid control message' })
      ws.close(1003)
      return
    }
    if (session !== null) session.sendControl(parsed.data)
    else earlyControls.push(parsed.data)
  }

  ws.on('message', onClientMessage)
  ws.on('close', () => {
    if (closed) return
    closed = true
    session?.close()
    log.info('stt session ended', { ms: Math.round(performance.now() - startedAt), audioBytes })
  })
  ws.on('error', () => {
    if (closed) return
    closed = true
    session?.close()
    log.warn('stt session failed', { reason: 'client-error' })
  })

  try {
    const opened = await stt.openSession({
      onMessage: (message) => {
        send(message)
        if (message.type === 'final' || message.type === 'error') {
          if (!closed && ws.readyState === WebSocket.OPEN) ws.close(1000)
        }
      },
      onClose: () => {
        if (!closed && ws.readyState === WebSocket.OPEN) ws.close(1000)
      },
    })
    if (closed) {
      opened.close()
      return
    }
    session = opened
    for (const ctrl of earlyControls.splice(0)) session.sendControl(ctrl)
    for (const pcm of earlyAudio.splice(0)) session.sendAudio(pcm)
  } catch {
    log.warn('stt session failed', { reason: 'open-threw' })
    send({ type: 'error', code: 'worker-failed', message: 'could not open speech session' })
    if (!closed && ws.readyState === WebSocket.OPEN) ws.close(1011)
  }
}
