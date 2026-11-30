// The QA helper's command handler (NCC-202). It keeps the launches in memory and runs launch, stop, stop all and
// clean one at a time (a serial queue), so two commands never change the same worktree, port or Serve entry, and
// FETCH_HEAD is the fetch's own. status and touch only read or mark the list, so they do not wait for a launch.
import { type LaunchDeps, type Launched, type LaunchMethod, launch, stopLaunch } from './launch.ts'
import type { HelperAnswer, HelperCommand } from './protocol.ts'

type Entry = { readonly repo: string; state: 'starting' | 'running'; launched?: Launched; touched: number }

export type Helper = { handle(command: HelperCommand): Promise<HelperAnswer> }

/** Idle timeout before a running launch auto-stops (R20: 4 hours). */
export const idleTimeoutMs = 4 * 60 * 60 * 1000

/** A handler over `deps`, with the launch method of each repository that has one; tests give their own `steps`. */
export function makeHelper(
  deps: LaunchDeps,
  methods: ReadonlyMap<string, LaunchMethod>,
  now: () => number,
  steps = { launch, stopLaunch },
): Helper {
  const entries = new Map<string, Entry>()
  let queue: Promise<unknown> = Promise.resolve()
  const serial = (work: () => Promise<HelperAnswer>): Promise<HelperAnswer> => {
    const done = queue.then(work)
    queue = done.catch(() => undefined)
    return done
  }
  const list = (): HelperAnswer => ({
    ok: true,
    launches: [...entries].map(([issue, e]) => ({ issue, repo: e.repo, state: e.state, url: e.launched?.url ?? null })),
  })
  const stop = async (issue: string) => {
    const launched = entries.get(issue)?.launched
    if (launched !== undefined) await steps.stopLaunch(deps, launched)
    entries.delete(issue)
  }
  const start = async (issue: string, repo: string, head: string): Promise<HelperAnswer> => {
    const method = methods.get(repo)
    if (method === undefined) return { ok: false, fault: 'noMethod' }
    if (entries.has(issue)) return list()
    const running = [...entries.values()].flatMap((e) => (e.launched === undefined ? [] : [e.launched]))
    // The limit is checked before the entry, so a status never lists more launches than an answer may hold.
    if (running.length >= 2) return { ok: false, fault: 'launchLimit' }
    entries.set(issue, { repo, state: 'starting', touched: now() })
    let result: Awaited<ReturnType<typeof steps.launch>>
    try {
      result = await steps.launch(deps, method, issue, head, running)
    } catch {
      // A launch step that threw gave no result: its entry goes, so it never blocks later launches.
      entries.delete(issue)
      return { ok: false, fault: 'failed' }
    }
    if (!result.ok) {
      entries.delete(issue)
      return { ok: false, fault: result.fault }
    }
    entries.set(issue, { repo, state: 'running', launched: result.launched, touched: now() })
    return list()
  }
  const reapIdle = async () => {
    const cutoff = now() - idleTimeoutMs
    for (const [issue, e] of entries) {
      if (e.state === 'running' && e.touched <= cutoff) await stop(issue)
    }
  }
  return {
    handle(command) {
      switch (command.kind) {
        case 'status': {
          const cutoff = now() - idleTimeoutMs
          const hasIdle = [...entries.values()].some((e) => e.state === 'running' && e.touched <= cutoff)
          return hasIdle
            ? serial(async () => {
                await reapIdle()
                return list()
              })
            : Promise.resolve(list())
        }
        case 'touch': {
          const entry = entries.get(command.issue)
          if (entry === undefined) return Promise.resolve({ ok: false, fault: 'notListed' })
          entry.touched = now()
          return Promise.resolve(list())
        }
        case 'launch':
          if ([...entries.values()].some((e) => e.state === 'starting')) {
            return Promise.resolve({ ok: false, fault: 'launching' })
          }
          return serial(() => start(command.issue, command.repo, command.head))
        case 'stop':
          return serial(async () => {
            const entry = entries.get(command.issue)
            if (entry === undefined) return { ok: false, fault: 'notListed' }
            if (entry.state === 'starting') return { ok: false, fault: 'launching' }
            await stop(command.issue)
            return list()
          })
        case 'stopAll':
          return serial(async () => {
            for (const [issue, e] of entries) if (e.state === 'running') await stop(issue)
            return list()
          })
        case 'clean':
          return serial(async () => {
            for (const issue of command.issues) if (entries.get(issue)?.state === 'running') await stop(issue)
            return list()
          })
      }
    },
  }
}
