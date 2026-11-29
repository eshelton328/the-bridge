import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { realRunner, stubRunner } from './runner.ts'

const node = process.execPath
const printArgs = 'process.stdout.write(JSON.stringify({ args: process.argv.slice(1), env: Object.keys(process.env) }))'

const Printed = z.object({ args: z.array(z.string()), env: z.array(z.string()) })
const printed = (stdout: string) => Printed.parse(JSON.parse(stdout))

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

describe('realRunner', () => {
  it('passes each argument as it is, with no shell', async () => {
    const odd = ['$(touch /tmp/x)', '; rm -rf ~', '`id`', '"quoted"']
    const ran = await realRunner.run({ file: node, args: ['-e', printArgs, ...odd], env: {} }, 10_000)
    expect(ran.code).toBe(0)
    expect(printed(ran.stdout).args).toEqual(odd)
  })

  it("gives a command only the environment it names, none of the helper's own", async () => {
    process.env.QA_HELPER_TEST_SECRET = 'not for children'
    const ran = await realRunner.run({ file: node, args: ['-e', printArgs], env: { ONLY: '1' } }, 10_000)
    delete process.env.QA_HELPER_TEST_SECRET
    // macOS adds __CF_USER_TEXT_ENCODING to the environment of every process it starts.
    expect(printed(ran.stdout).env.filter((k) => !k.startsWith('__CF_'))).toEqual(['ONLY'])
  })

  it('gives the exit code, and null when the time limit ends a command', async () => {
    expect((await realRunner.run({ file: node, args: ['-e', 'process.exit(3)'], env: {} }, 10_000)).code).toBe(3)
    const slow = await realRunner.run({ file: node, args: ['-e', 'setTimeout(() => {}, 60_000)'], env: {} }, 200)
    expect(slow.code).toBeNull()
  })

  it('ends a command that ignores SIGTERM at its time limit, with the workers that it started', async () => {
    const script = [
      "process.on('SIGTERM', () => {})",
      "const worker = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'])",
      'process.stdout.write(String(worker.pid))',
      'setTimeout(() => process.exit(0), 60_000)',
    ].join(';')
    const ran = await realRunner.run({ file: node, args: ['-e', script], env: {} }, 500)
    expect(ran.code).toBeNull()
    const worker = Number(ran.stdout)
    expect(worker).toBeGreaterThan(0)
    await expect.poll(() => alive(worker)).toBe(false)
  }, 10_000)

  it('ends at the time limit when a worker that left the group still holds stdout', async () => {
    const script = [
      "process.on('SIGTERM', () => {})",
      "const worker = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20_000)'], { detached: true, stdio: ['ignore', 'inherit', 'ignore'] })",
      'process.stdout.write(String(worker.pid))',
      'setTimeout(() => process.exit(0), 60_000)',
    ].join(';')
    const ran = await realRunner.run({ file: node, args: ['-e', script], env: {} }, 500)
    expect(ran.code).toBeNull()
    process.kill(Number(ran.stdout), 'SIGKILL')
  }, 10_000)
})

describe('stubRunner', () => {
  it('records each command and signal, gives the answers it was given, and runs nothing', async () => {
    const runner = stubRunner((command) => ({ code: command.args[0] === 'fail' ? 1 : 0, stdout: 'out' }))
    const command = { file: '/no/such/program', args: ['fail'], env: { TOKEN: 'x' } }
    expect(await runner.run(command, 1000)).toEqual({ code: 1, stdout: 'out' })
    expect(runner.signal(31_337, 'SIGTERM')).toBe(true)
    expect(runner.calls).toEqual([command])
    expect(runner.signals).toEqual([{ pid: 31_337, signal: 'SIGTERM' }])
  })
})
