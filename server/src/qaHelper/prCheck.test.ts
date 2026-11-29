import { describe, expect, it } from 'vitest'
import { checkPr } from './prCheck.ts'
import { stubRunner } from './runner.ts'

const head = 'b'.repeat(40)
const repository = { owner: 'owner', name: 'example-app' }
const env = { PATH: '/usr/bin', HOME: '/home/owner' }

/** A PR of the commits/<head>/pulls reply; each field can be changed. */
const pull = (change: { state?: string; login?: string; headRepo?: string | null; sha?: string } = {}) => ({
  number: 12,
  state: change.state ?? 'open',
  user: { login: change.login ?? 'owner' },
  head: {
    sha: change.sha ?? head,
    repo: change.headRepo === null ? null : { full_name: change.headRepo ?? 'owner/example-app' },
  },
  base: { repo: { full_name: 'owner/example-app' } },
})

const check = (reply: unknown, code = 0) => {
  const runner = stubRunner(() => ({ code, stdout: typeof reply === 'string' ? reply : JSON.stringify(reply) }))
  return { runner, result: checkPr(runner, env, repository, head, 'owner') }
}

describe('checkPr', () => {
  it("takes the owner's open PR from the base repository at the asked head", async () => {
    const { runner, result } = check([pull()])
    expect(await result).toEqual({ ok: true, pr: 12 })
    expect(runner.calls).toEqual([
      { file: 'gh', args: ['api', '-X', 'GET', `repos/owner/example-app/commits/${head}/pulls`], env },
    ])
  })

  it.each([
    ['a fork', [pull({ headRepo: 'someone/example-app' })], 'fork'],
    ['a fork whose repository is gone', [pull({ headRepo: null })], 'fork'],
    ['a PR of another author', [pull({ login: 'someone' })], 'notOwner'],
    ['a closed PR', [pull({ state: 'closed' })], 'notOpen'],
    ['no PR', [], 'notOpen'],
    ['two open PRs at the head', [pull(), { ...pull(), number: 13 }], 'notOpen'],
    ['a head that moved', [pull({ sha: 'c'.repeat(40) })], 'headMoved'],
    ['a reply that is not JSON', 'not json', 'failed'],
    ['a reply the schema rejects', [{ number: 12 }], 'failed'],
  ])('refuses %s', async (_, reply, refusal) => {
    expect(await check(reply).result).toEqual({ ok: false, refusal })
  })

  it('takes the PR at the head when the commit is also in another open PR', async () => {
    const other = { ...pull({ sha: 'c'.repeat(40) }), number: 9 }
    expect(await check([other, pull()]).result).toEqual({ ok: true, pr: 12 })
  })

  it('refuses when gh fails', async () => {
    expect(await check([pull()], 1).result).toEqual({ ok: false, refusal: 'failed' })
  })

  it('gives gh only PATH and HOME', async () => {
    const { runner, result } = check([pull()])
    await result
    expect(runner.calls[0]?.env).toEqual({ PATH: '/usr/bin', HOME: '/home/owner' })
  })
})
