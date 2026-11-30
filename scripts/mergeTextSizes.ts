// `pnpm check:text-sizes:merge <dir>`: merges the shard files that
// `pnpm check:text-sizes --shard k/n --out <file>` wrote into <dir> and
// judges the whole run as a full run of check:text-sizes does: the same
// JSON line, exit 1 on a new cut, an unused entry of textSizesAccepted.ts
// or an error. A missing or unreadable shard file, a lost state and shards
// that list different states are errors (textSizesLib.ts mergeShards).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { accepted } from './textSizesAccepted.ts'
import { mergeShards, type ShardResult, verdictOf } from './textSizesLib.ts'

const dir = process.argv[2]
if (dir === undefined || process.argv.length !== 3) {
  console.error('usage: pnpm check:text-sizes:merge <dir of shard files>')
  process.exit(2)
}

// The file a shard wrote (ShardResult), parsed, as another CI job wrote it.
const ShardFile = z.object({
  shard: z.object({ index: z.number(), total: z.number() }),
  all: z.array(z.string()),
  states: z.array(z.string()),
  checked: z.number(),
  counts: z.record(z.string(), z.object({ small: z.number(), default: z.number(), large: z.number() })),
  problems: z.array(
    z.object({
      key: z.string(),
      match: z.string(),
      text: z.string(),
      kind: z.enum(['clipped', 'overflow', 'truncated', 'broken-word', 'field-clipped', 'overlap']),
      by: z.number(),
      state: z.string(),
      size: z.enum(['default', 'large']),
    }),
  ),
  errors: z.array(z.string()),
})

const parts: ShardResult[] = []
const unreadable: string[] = []
for (const name of existsSync(dir)
  ? readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
  : []) {
  try {
    parts.push(ShardFile.parse(JSON.parse(readFileSync(join(dir, name), 'utf8'))))
  } catch {
    unreadable.push(`${name}: not a shard result`)
  }
}
const merged = mergeShards(parts)
const verdict = verdictOf({ ...merged, errors: [...unreadable, ...merged.errors] }, accepted)
console.log(JSON.stringify(verdict))
process.exitCode = verdict.ok ? 0 : 1
