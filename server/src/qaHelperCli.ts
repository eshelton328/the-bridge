// `pnpm qa-helper`: the QA launch helper (NCC-202), which its launchd job runs; never the served server. It reads
// only the variables below, takes the launch methods from the facts `qa` file, and serves the helper's socket.
import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
import { isInside, makeOwnDir, pathKind, realPath, removeInside } from './qaHelper/disk.ts'
import { methodsOf } from './qaHelper/facts.ts'
import { makeHelper } from './qaHelper/helper.ts'
import { realRunner } from './qaHelper/runner.ts'
import { serveHelper } from './qaHelper/socket.ts'

// A path or value here goes into a step's environment, so none may hold a placeholder's brace.
const path = z.string().regex(/^\/[^{}]*$/)
const Env = z.object({
  QA_HELPER_DIR: path,
  QA_HELPER_FACTS: path,
  QA_HELPER_STATE: path,
  QA_HELPER_BRAIN: path,
  QA_HELPER_OWNER: z.string().regex(/^[A-Za-z0-9-]{1,39}$/),
  QA_HELPER_HOST: z.string().regex(/^[a-z0-9.-]+$/),
  PATH: z.string().min(1),
  HOME: path,
})

const stop = (text: string, code: number): never => {
  process.stderr.write(`${text}\n`)
  process.exit(code)
}

const env = Env.safeParse(process.env)
if (!env.success) {
  stop(
    'usage: QA_HELPER_DIR, QA_HELPER_FACTS, QA_HELPER_STATE, QA_HELPER_BRAIN, QA_HELPER_OWNER and QA_HELPER_HOST must be set',
    2,
  )
} else {
  const e = env.data
  const methods = methodsOf(readFileSync(e.QA_HELPER_FACTS, 'utf8'), {
    brainDir: e.QA_HELPER_BRAIN,
    host: e.QA_HELPER_HOST,
    ownerLogin: e.QA_HELPER_OWNER,
  })
  // The launch folders hold a git clone of the brain, so they stay out of the harness folder that `ncc check` reads.
  const real = (path: string) => realPath(path) ?? path
  const harness = real(dirname(e.QA_HELPER_BRAIN))
  const state = real(e.QA_HELPER_STATE)
  if (!methods.ok) stop('The facts qa file failed a check', 2)
  else if (isInside(state, harness) || [...methods.value.values()].some((m) => isInside(state, real(dirname(m.clone)))))
    stop('QA_HELPER_STATE must be outside the harness folder and the project folders', 2)
  else {
    const helper = makeHelper(
      {
        runner: realRunner,
        env: { PATH: e.PATH, HOME: e.HOME },
        ownerLogin: e.QA_HELPER_OWNER,
        host: e.QA_HELPER_HOST,
        launchRoot: e.QA_HELPER_STATE,
        pathKind,
        realPath,
        makeDir: makeOwnDir,
        removeDir: removeInside(e.QA_HELPER_STATE),
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      },
      methods.value,
      Date.now,
    )
    serveHelper(e.QA_HELPER_DIR, (command) => helper.handle(command)).catch((error: unknown) => {
      stop(error instanceof Error ? error.message : 'The QA helper did not start', 1)
    })
  }
}
