// The brain's System facts on disk (NCC-210): `<brain>/projects/<slug>/facts/system.json`,
// read only, only a plain file whose real path stays in its project folder and
// that the contract's schema takes. No file is null (a System diagram with no
// device or proxy); a bad file is `bad-facts`, so the run fails and the page
// shows it, never an empty diagram. A fault gives its code only, no path.
import { lstat, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { type ProjectSlug, SystemFacts } from '@bridge/contract'
import { err, ok } from '@bridge/shared'
import type { SystemFactsSource } from '../services/systemFacts.ts'
import { readInside } from './projectIdeas.ts'

/** A facts file larger than this is not read. */
const maxFactsBytes = 64 * 1024

const codeOf = (thrown: unknown) =>
  thrown instanceof Error && 'code' in thrown && typeof thrown.code === 'string' ? thrown.code : 'unknown'

export function createDiskSystemFacts(brainDir: string): SystemFactsSource {
  return {
    async read(slug: ProjectSlug) {
      try {
        const folder = await realpath(join(brainDir, 'projects', slug))
        const path = join(folder, 'facts', 'system.json')
        // lstat, not realpath: a dangling symlink is a bad file, never "no file".
        const missing = await lstat(path).then(
          () => null,
          (e: unknown) => codeOf(e),
        )
        if (missing === 'ENOENT') return ok(null)
        if (missing !== null) return err({ reason: 'failed', code: missing })
        const text = await readInside(folder, path, maxFactsBytes)
        if (text === null) return err({ reason: 'failed', code: 'bad-facts' })
        let data: unknown
        try {
          data = JSON.parse(text)
        } catch {
          return err({ reason: 'failed', code: 'bad-facts' })
        }
        const parsed = SystemFacts.safeParse(data)
        return parsed.success ? ok(parsed.data) : err({ reason: 'failed', code: 'bad-facts' })
      } catch (thrown) {
        return err({ reason: 'failed', code: codeOf(thrown) })
      }
    },
  }
}
