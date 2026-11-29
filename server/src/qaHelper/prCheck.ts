// The helper's own check of R15 (NCC-202): a launch takes only an open PR of the owner, from the base repository
// and never a fork, at the asked head. The server checks this too, but the helper takes the server's values as a
// request, so it asks GitHub again before any command of a launch runs. It reads the PRs of the head commit with a
// read-only `gh api` call, run with an argument list and only PATH and HOME (gh reads its own login).
import { z } from 'zod'
import type { CommandRunner } from './runner.ts'

export type GitHubRepository = { readonly owner: string; readonly name: string }
export type PrRefusal = 'notOpen' | 'notOwner' | 'fork' | 'headMoved' | 'failed'

const Pulls = z.array(
  z.object({
    number: z.number().int().positive(),
    state: z.string(),
    user: z.object({ login: z.string() }),
    head: z.object({ sha: z.string(), repo: z.object({ full_name: z.string() }).nullable() }),
    base: z.object({ repo: z.object({ full_name: z.string() }) }),
  }),
)

/**
 * The number of the one open PR whose head is `head` in `repository`, when the owner wrote it in that repository;
 * else why the launch is refused. A gh fault or a reply the schema rejects is `failed`.
 */
export async function checkPr(
  runner: CommandRunner,
  env: { readonly PATH: string; readonly HOME: string },
  repository: GitHubRepository,
  head: string,
  ownerLogin: string,
): Promise<{ ok: true; pr: number } | { ok: false; refusal: PrRefusal }> {
  const slug = `${repository.owner}/${repository.name}`
  const ran = await runner.run(
    {
      file: 'gh',
      args: ['api', '-X', 'GET', `repos/${slug}/commits/${head}/pulls`],
      env: { PATH: env.PATH, HOME: env.HOME },
    },
    30_000,
  )
  if (ran.code !== 0) return { ok: false, refusal: 'failed' }
  let reply: unknown
  try {
    reply = JSON.parse(ran.stdout)
  } catch {
    return { ok: false, refusal: 'failed' }
  }
  const pulls = Pulls.safeParse(reply)
  if (!pulls.success) return { ok: false, refusal: 'failed' }
  const open = pulls.data.filter((p) => p.state === 'open' && p.base.repo.full_name === slug)
  // The commit can be in more PRs than the one whose head it is, so only a PR at the head counts.
  const atHead = open.filter((p) => p.head.sha === head)
  const [pull] = atHead
  if (pull === undefined) return { ok: false, refusal: open.length > 0 ? 'headMoved' : 'notOpen' }
  if (atHead.length > 1) return { ok: false, refusal: 'notOpen' }
  if (pull.head.repo?.full_name !== slug) return { ok: false, refusal: 'fork' }
  if (pull.user.login !== ownerLogin) return { ok: false, refusal: 'notOwner' }
  return { ok: true, pr: pull.number }
}
