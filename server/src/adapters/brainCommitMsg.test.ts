// `brainCommitMsg.sh` is a copy of the brain's `toolkit/hooks/commit-msg`, so a test of a brain write runs the brain's
// commit rule on a machine with no brain, as CI is. This test holds the copy equal to the brain's hook where the brain
// is, and checks that the copy refuses a header the rule refuses.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const pinnedHook = join(dirname(fileURLToPath(import.meta.url)), 'brainCommitMsg.sh')
const brainHook = join(homedir(), 'ncc-1701', 'engine', 'toolkit', 'hooks', 'commit-msg')

const check = async (message: string) => {
  const dir = await mkdtemp(join(tmpdir(), 'bridge-hook-'))
  try {
    await writeFile(join(dir, 'MSG'), message)
    execFileSync(pinnedHook, [join(dir, 'MSG')], { cwd: dir, stdio: 'pipe' })
    return true
  } catch {
    return false
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('brainCommitMsg.sh', () => {
  it('is the brain hook on a machine that has the brain', async () => {
    const pinned = await readFile(pinnedHook, 'utf8')
    expect(pinned).toContain('commits-and-prs.md')
    if (existsSync(brainHook)) expect(pinned).toBe(await readFile(brainHook, 'utf8'))
  })

  it('takes a conventional header and refuses another', async () => {
    expect(await check('chore(new-app): park an idea\n')).toBe(true)
    expect(await check('Park an idea\n')).toBe(false)
  })
})
