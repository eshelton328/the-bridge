// The QA helper's socket (NCC-202). Node cannot read the peer uid of a Unix socket, so a client proves itself with
// a secret file instead: the helper refuses to start unless its folder is a real 0700 folder of its own user, writes
// a new secret of 32 random bytes at each start (0600, O_EXCL, then renamed into place), and listens on a 0600
// socket. A connection sends the secret's line, then one command line, and gets one answer line. A missing or wrong
// secret or a bad line gets `refused`, and no command runs. The secret is never in an argument, a log or an answer.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { closeSync, constants, lstatSync, openSync, renameSync, unlinkSync, writeSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { join } from 'node:path'
import { answerLine, type HelperAnswer, type HelperCommand, maxLine, parseCommand } from './protocol.ts'

/** Why the helper did not start; no path or value is in it. */
export class HelperStartError extends Error {
  readonly reason: 'folder' | 'socketPath' | 'socketMode'
  constructor(reason: HelperStartError['reason']) {
    super(`The QA helper did not start: ${reason}`)
    this.reason = reason
  }
}

const isOwn = (mode: number, uid: number, want: number) => (mode & 0o777) === want && uid === process.getuid?.()

/** Writes a new secret to `dir/secret`: a new 0600 file, never one that was there, then renamed into place. */
function writeSecret(dir: string): Buffer {
  const secret = Buffer.from(randomBytes(32).toString('hex'))
  // A random name, so a file left by a crash never blocks the O_EXCL open.
  const temp = join(dir, `secret.${randomBytes(8).toString('hex')}.new`)
  const fd = openSync(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
  try {
    writeSync(fd, secret)
  } finally {
    closeSync(fd)
  }
  renameSync(temp, join(dir, 'secret'))
  return secret
}

/** The command of a connection's two lines, or undefined for any fault; the secret's check takes the same time. */
function commandOf(secret: Buffer, text: string): HelperCommand | undefined {
  const [given, line, rest] = text.split('\n')
  if (given === undefined || line === undefined || rest !== '') return undefined
  const bytes = Buffer.from(given)
  const same = bytes.length === secret.length && timingSafeEqual(bytes, secret)
  return same ? parseCommand(line) : undefined
}

/**
 * Starts the helper's socket in `dir`; each command goes to `handle`. A client has `lineWaitMs` in all for its two
 * lines; after them no timer runs, so a long launch keeps its connection until it answers.
 */
export async function serveHelper(
  dir: string,
  handle: (command: HelperCommand) => Promise<HelperAnswer>,
  lineWaitMs = 5000,
): Promise<Server> {
  const folder = lstatSync(dir)
  if (!folder.isDirectory() || !isOwn(folder.mode, folder.uid, 0o700)) throw new HelperStartError('folder')
  const socket = join(dir, 'helper.sock')
  const old = lstatSync(socket, { throwIfNoEntry: false })
  if (old !== undefined && !old.isSocket()) throw new HelperStartError('socketPath')
  if (old !== undefined) unlinkSync(socket)
  const secret = writeSecret(dir)
  const server = createServer((client) => {
    let text = ''
    const refuse = () => client.end(answerLine({ ok: false, fault: 'refused' }))
    const timer = setTimeout(() => client.destroy(), lineWaitMs)
    client.setEncoding('utf8')
    client.on('data', (chunk: string) => {
      text += chunk
      if (text.length > secret.length + maxLine + 2) {
        refuse()
        return
      }
      if (text.split('\n').length < 3) return
      client.removeAllListeners('data')
      clearTimeout(timer)
      const command = commandOf(secret, text)
      if (command === undefined) {
        refuse()
        return
      }
      void handle(command)
        .then(answerLine)
        .catch(() => answerLine({ ok: false, fault: 'failed' }))
        .then((line) => client.end(line))
    })
    client.on('error', () => client.destroy())
    client.on('close', () => {
      clearTimeout(timer)
    })
  })
  const mask = process.umask(0o177)
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(socket, resolve)
    })
  } finally {
    process.umask(mask)
  }
  const made = lstatSync(socket)
  if (!made.isSocket() || !isOwn(made.mode, made.uid, 0o600)) {
    server.close()
    throw new HelperStartError('socketMode')
  }
  return server
}
