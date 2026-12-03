import { createServer } from 'node:http'
import { MachineId } from '@bridge/contract'
import { afterEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { createFakeAgents } from '../adapters/fakeAgents.ts'
import { createApp } from '../app.ts'
import { memoryLogger } from '../logger.ts'
import type { SttPort, SttSessionHandlers } from '../services/stt.ts'
import { attachSttWebSocket, sttStreamPath } from './stt.ts'

const owner = 'owner@example.com'

function createFakeStt() {
  const receivedAudio: Uint8Array[] = []
  const receivedControls: unknown[] = []
  let handlers: SttSessionHandlers | null = null
  const port: SttPort = {
    status: () => Promise.resolve({ available: true, model: 'voxtral-mini-4b-realtime-4bit' }),
    openSession: (nextHandlers) => {
      handlers = nextHandlers
      nextHandlers.onMessage({ type: 'ready', model: 'voxtral-mini-4b-realtime-4bit' })
      return Promise.resolve({
        sendAudio: (pcm) => {
          receivedAudio.push(pcm)
          nextHandlers.onMessage({ type: 'delta', text: 'hello ' })
        },
        sendControl: (ctrl) => {
          receivedControls.push(ctrl)
          if (ctrl.type === 'stop') {
            nextHandlers.onMessage({ type: 'final', text: 'Hello from secret transcript.' })
          }
        },
        close: () => {
          handlers = null
        },
      })
    },
  }
  return { port, receivedAudio, receivedControls, handlers: () => handlers }
}

describe('stt routes', () => {
  const servers: Array<() => Promise<void>> = []

  afterEach(async () => {
    for (const stop of servers.splice(0)) await stop()
  })

  it('reports stt status over HTTP', async () => {
    const fake = createFakeStt()
    const { log } = memoryLogger()
    const app = createApp({ agents: createFakeAgents(MachineId.parse('mac-mini')), owner, log, stt: fake.port })
    const res = await app.request('http://127.0.0.1/api/stt/status', { headers: { host: '127.0.0.1' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ available: true, model: 'voxtral-mini-4b-realtime-4bit' })
  })

  async function startServer(stt: SttPort) {
    const logger = memoryLogger()
    const httpServer = createServer((_req, res) => {
      res.writeHead(404)
      res.end()
    })
    const ws = attachSttWebSocket(httpServer, { stt, owner, log: logger.log })
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', resolve)
    })
    const addr = httpServer.address()
    if (addr === null || typeof addr === 'string') throw new Error('expected AddressInfo')
    const port = addr.port
    servers.push(
      () =>
        new Promise<void>((resolve) => {
          ws.close()
          httpServer.close(() => resolve())
        }),
    )
    return { port, logger }
  }

  it('rejects WebSocket upgrades from another Tailscale user with 403', async () => {
    const fake = createFakeStt()
    const { port } = await startServer(fake.port)
    const status = await new Promise<number>((resolve, reject) => {
      const client = new WebSocket(`ws://127.0.0.1:${String(port)}${sttStreamPath}`, {
        headers: { 'Tailscale-User-Login': 'intruder@example.com' },
      })
      client.on('unexpected-response', (_req, res) => {
        resolve(res.statusCode ?? 0)
      })
      client.on('error', reject)
      client.on('open', () => {
        client.close()
        reject(new Error('expected upgrade rejection'))
      })
    })
    expect(status).toBe(403)
  })

  it('streams binary PCM and control messages and never logs transcript text', async () => {
    const fake = createFakeStt()
    const { port, logger } = await startServer(fake.port)
    const messages: unknown[] = []

    await new Promise<void>((resolve, reject) => {
      const client = new WebSocket(`ws://127.0.0.1:${String(port)}${sttStreamPath}`, {
        headers: { 'Tailscale-User-Login': owner },
      })
      client.on('error', reject)
      client.on('open', () => {
        client.send(JSON.stringify({ type: 'start', delayMs: 240 }))
        client.send(Buffer.alloc(320))
        client.send(JSON.stringify({ type: 'stop' }))
      })
      client.on('message', (data) => {
        messages.push(JSON.parse(String(data)))
      })
      client.on('close', () => resolve())
    })

    expect(messages).toEqual([
      { type: 'ready', model: 'voxtral-mini-4b-realtime-4bit' },
      { type: 'delta', text: 'hello ' },
      { type: 'final', text: 'Hello from secret transcript.' },
    ])
    expect(fake.receivedAudio).toHaveLength(1)
    expect(fake.receivedAudio[0]?.byteLength).toBe(320)
    expect(fake.receivedControls).toEqual([{ type: 'start', delayMs: 240 }, { type: 'stop' }])
    expect(logger.text()).not.toContain('secret transcript')
    expect(logger.text()).not.toContain('hello')
  })

  it('returns bad-message error on invalid client control JSON', async () => {
    const fake = createFakeStt()
    const { port } = await startServer(fake.port)
    const messages: unknown[] = []

    await new Promise<void>((resolve, reject) => {
      const client = new WebSocket(`ws://127.0.0.1:${String(port)}${sttStreamPath}`)
      client.on('error', reject)
      client.on('open', () => {
        client.send(JSON.stringify({ type: 'bogus' }))
      })
      client.on('message', (data) => {
        messages.push(JSON.parse(String(data)))
      })
      client.on('close', () => resolve())
    })

    expect(messages).toContainEqual({
      type: 'error',
      code: 'bad-message',
      message: 'invalid control message',
    })
  })
})
