import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ProjectSlug } from '@bridge/contract'
import { afterEach, describe, expect, it } from 'vitest'
import { createDiskSystemFacts } from './diskSystemFacts.ts'
import { sampleFacts, systemFactsContract } from './systemFactsContract.ts'

const made: string[] = []
afterEach(async () => {
  for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true })
})

async function brain() {
  const dir = await mkdtemp(join(tmpdir(), 'facts-'))
  made.push(dir)
  await mkdir(join(dir, 'projects', 'ncc-1701', 'facts'), { recursive: true })
  return dir
}
const factsFile = (dir: string) => join(dir, 'projects', 'ncc-1701', 'facts', 'system.json')
const slug = ProjectSlug.parse('ncc-1701')

describe('disk System facts', () => {
  systemFactsContract(async (_slug, facts) => {
    const dir = await brain()
    if (facts === 'bad') await writeFile(factsFile(dir), JSON.stringify({ ...sampleFacts, extra: true }))
    else if (facts !== null) await writeFile(factsFile(dir), JSON.stringify(facts))
    return createDiskSystemFacts(dir)
  })

  it('makes a file that is not JSON bad-facts', async () => {
    const dir = await brain()
    await writeFile(factsFile(dir), '{ machine: Mac')
    expect(await createDiskSystemFacts(dir).read(slug)).toEqual({
      ok: false,
      error: { reason: 'failed', code: 'bad-facts' },
    })
  })

  it('makes a dangling symlink bad-facts, never no file', async () => {
    const dir = await brain()
    await symlink(join(dir, 'gone.json'), factsFile(dir))
    expect(await createDiskSystemFacts(dir).read(slug)).toEqual({
      ok: false,
      error: { reason: 'failed', code: 'bad-facts' },
    })
  })

  it('makes a file over 64 KiB bad-facts', async () => {
    const dir = await brain()
    // Good facts with spaces after them, so only the size cap refuses the file.
    await writeFile(factsFile(dir), JSON.stringify(sampleFacts) + ' '.repeat(65 * 1024))
    expect(await createDiskSystemFacts(dir).read(slug)).toEqual({
      ok: false,
      error: { reason: 'failed', code: 'bad-facts' },
    })
  })

  it('does not follow a symlink out of the project folder', async () => {
    const dir = await brain()
    const outside = join(dir, 'outside.json')
    await writeFile(outside, JSON.stringify(sampleFacts))
    await symlink(outside, factsFile(dir))
    expect(await createDiskSystemFacts(dir).read(slug)).toEqual({
      ok: false,
      error: { reason: 'failed', code: 'bad-facts' },
    })
  })
})
