// Reads a GitHub PR's head commit SHA and combined check status via `gh` (f-008 increment three, R7, R9).
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { type ProjectSlug, RepositoryId } from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import { z } from 'zod'

export type PrLaunchInfo = {
  readonly headSha: string
  readonly ciFailing: boolean
}

export type PrInfoSource = {
  read(
    repository: { readonly owner: string; readonly name: string },
    pr: number,
  ): Promise<Result<PrLaunchInfo, { readonly code: string }>>
}

const PrReply = z.object({
  head: z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/) }),
})

const ChecksReply = z.object({
  check_runs: z.array(
    z.object({
      status: z.string(),
      conclusion: z.string().nullable(),
    }),
  ),
})

const failingConclusions = new Set(['failure', 'timed_out', 'action_required', 'startup_failure'])

function runGh(
  command: string,
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): Promise<Result<string, { readonly code: string }>> {
  return new Promise((resolve) => {
    const kept: Record<string, string> = {}
    for (const key of ['PATH', 'HOME', 'GH_TOKEN', 'GITHUB_TOKEN']) {
      const value = env[key]
      if (value !== undefined) kept[key] = value
    }
    execFile(
      command,
      [...args],
      { env: kept, timeout: 15_000, maxBuffer: 2 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout) => {
        if (error !== null) {
          const code = typeof error.code === 'number' ? `exit-${String(error.code)}` : (error.code ?? 'unknown')
          resolve(err({ code: error.killed === true ? 'timeout' : code }))
          return
        }
        resolve(ok(stdout))
      },
    )
  })
}

/** Reads a PR's head SHA and whether any check run on that commit failed. */
export function createGhPrInfo({
  command = 'gh',
  env = process.env,
}: {
  readonly command?: string
  readonly env?: Readonly<Record<string, string | undefined>>
} = {}): PrInfoSource {
  return {
    async read(repository, pr) {
      const repoPath = `${repository.owner}/${repository.name}`
      const prRes = await runGh(command, ['api', `repos/${repoPath}/pulls/${String(pr)}`], env)
      if (!prRes.ok) return prRes
      let prJson: unknown
      try {
        prJson = JSON.parse(prRes.value)
      } catch {
        return err({ code: 'json' })
      }
      const parsedPr = PrReply.safeParse(prJson)
      if (!parsedPr.success) return err({ code: 'schema' })
      const headSha = parsedPr.data.head.sha
      const checksRes = await runGh(command, ['api', `repos/${repoPath}/commits/${headSha}/check-runs`], env)
      let ciFailing = false
      if (checksRes.ok) {
        try {
          const parsedChecks = ChecksReply.safeParse(JSON.parse(checksRes.value))
          if (parsedChecks.success) {
            ciFailing = parsedChecks.data.check_runs.some(
              (c) => c.status === 'completed' && c.conclusion !== null && failingConclusions.has(c.conclusion),
            )
          }
        } catch {
          // Non-fatal: treat unreadable checks as not failing.
        }
      }
      return ok({ headSha, ciFailing })
    },
  }
}

/** Which repositories of a project have a `web` launch method in `<brain>/projects/<slug>/facts/qa.json`. */
export type QaMethodsReader = {
  read(slug: ProjectSlug): Promise<ReadonlySet<RepositoryId>>
}

const QaFactsSummary = z.object({
  repositories: z.record(RepositoryId, z.object({ method: z.enum(['web', 'none']) })),
})

export function createDiskQaMethods(brainDir: string): QaMethodsReader {
  return {
    async read(slug) {
      try {
        const text = await readFile(join(brainDir, 'projects', slug, 'facts', 'qa.json'), 'utf8')
        const parsed = QaFactsSummary.safeParse(JSON.parse(text))
        if (!parsed.success) return new Set()
        const web = new Set<RepositoryId>()
        for (const [id, spec] of Object.entries(parsed.data.repositories)) {
          const repo = RepositoryId.safeParse(id)
          if (repo.success && spec.method === 'web') web.add(repo.data)
        }
        return web
      } catch {
        return new Set()
      }
    },
  }
}
