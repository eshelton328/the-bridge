// Reads the models available in the local Antigravity CLI (`agy models`), cached briefly in memory.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { AgyModel, type AgyModelOption } from '@bridge/contract'

const execFileAsync = promisify(execFile)
const cacheTtlMs = 10 * 60_000
const timeoutMs = 10_000

/** Strips ANSI CSI/OSC escapes and spinner carriage returns from CLI output. */
function cleanLine(raw: string): string {
  // Keep only the text after the last carriage return (spinner overwrites the line with \r).
  const last = raw.split('\r').pop() ?? ''
  // Remove ANSI escape sequences.
  return last.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trim()
}

/** Parses `agy models` stdout (`<id>   <Human Label>`) into contract-checked options. */
export function parseAgyModels(stdout: string): AgyModelOption[] {
  const seen = new Set<string>()
  const models: AgyModelOption[] = []
  for (const raw of stdout.split('\n')) {
    const line = cleanLine(raw)
    if (line === '') continue
    const match = /^([a-z0-9][a-z0-9._-]{0,63})\s+(.+)$/.exec(line)
    if (match === null) continue
    const id = AgyModel.safeParse(match[1])
    const label = match[2]?.trim()
    if (!id.success || !label || seen.has(id.data)) continue
    seen.add(id.data)
    models.push({ id: id.data, label })
  }
  return models
}

let cached: { readonly at: number; readonly models: readonly AgyModelOption[] } | undefined

export async function readAgyModels(
  run: () => Promise<string> = async () => {
    const { stdout } = await execFileAsync('agy', ['models'], { timeout: timeoutMs, encoding: 'utf8' })
    return stdout
  },
  now: () => number = Date.now,
): Promise<readonly AgyModelOption[]> {
  if (cached !== undefined && now() - cached.at < cacheTtlMs) return cached.models
  try {
    const models = parseAgyModels(await run())
    if (models.length > 0) cached = { at: now(), models }
    return models
  } catch {
    return cached?.models ?? []
  }
}

export function clearAgyModelsCache(): void {
  cached = undefined
}
