// Tests for ciPlan.ts. Run with `pnpm test:scripts`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { fidelityStarts, isFidelityInput, scriptInputs } from './ciPlan.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const readRepo = (path: string): string | undefined => {
  try {
    return readFileSync(root + path, 'utf8')
  } catch {
    return undefined
  }
}
const list = (dir: string): string[] =>
  readdirSync(root + dir, { recursive: true, encoding: 'utf8' }).map((name) => `${dir}/${name}`)
const starts = fidelityStarts(list)

void test('the import walk follows relative imports at any depth, and leaves out scripts/fidelity/', () => {
  const files: Record<string, string> = {
    'scripts/fidelity/a.ts': "import { b } from '../b.ts'\nimport './c.ts'",
    'scripts/fidelity/c.ts': "export const c = await import('../d.ts')",
    'scripts/b.ts': "import { e } from './e.ts'",
    'scripts/d.ts': '',
    'scripts/e.ts': "import { z } from 'zod'",
  }
  assert.deepEqual([...scriptInputs((p) => files[p], ['scripts/fidelity/a.ts'])].sort(), [
    'scripts/b.ts',
    'scripts/d.ts',
    'scripts/e.ts',
  ])
})

void test('an import whose file is gone stays an input, so deleting it runs fidelity', () => {
  const files: Record<string, string> = { 'scripts/fidelity/a.ts': "import { gone } from '../gone.ts'" }
  const imports = scriptInputs((p) => files[p], ['scripts/fidelity/a.ts'])
  assert.ok(imports.has('scripts/gone.ts'))
  assert.equal(isFidelityInput('scripts/gone.ts', imports), true)
})

void test('the web build counts: web/vite.config.ts imports scripts/keyboardTracePlugin.ts, which is an input', () => {
  const imports = scriptInputs(readRepo, starts)
  assert.ok(starts.includes('web/vite.config.ts'))
  assert.equal(isFidelityInput('scripts/keyboardTracePlugin.ts', imports), true)
})

void test('in this repo the fidelity scripts import genRegistry.ts, and it is an input', () => {
  const imports = scriptInputs(readRepo, starts)
  assert.ok(imports.has('scripts/genRegistry.ts'))
  for (const path of imports) assert.equal(isFidelityInput(path, imports), true, path)
})

void test('the text size check, its shard merge and the files they import are inputs, so its jobs run when they change', () => {
  const imports = scriptInputs(readRepo, starts)
  for (const path of ['scripts/checkTextSizes.ts', 'scripts/textSizesLib.ts', 'scripts/textSizesAccepted.ts'])
    assert.equal(isFidelityInput(path, imports), true, path)
  assert.equal(isFidelityInput('scripts/mergeTextSizes.ts', imports), true)
})

void test('web, references, fidelity, shared, config, lockfile and workflow files are inputs', () => {
  const imports = scriptInputs(readRepo, starts)
  for (const path of [
    'web/src/app/InboxRoute.tsx',
    'web/AGENTS.md',
    'references/inbox/D01/frame.json',
    'references/AGENTS.md',
    'scripts/fidelity/checkIcons.ts',
    'scripts/fidelity/AGENTS.md',
    'shared/src/result.ts',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'tsconfig.base.json',
    '.github/workflows/ci.yml',
    '.github/actions/setup/action.yml',
    'newfolder/anything.ts',
  ])
    assert.equal(isFidelityInput(path, imports), true, path)
})

void test('Markdown outside web/ and references/ and scripts the fidelity job does not import are not inputs', () => {
  const imports = scriptInputs(readRepo, starts)
  for (const path of [
    'README.md',
    'AGENTS.md',
    'shared/AGENTS.md',
    'scripts/AGENTS.md',
    'scripts/testShardTimes.json',
    'scripts/checkCi.ts',
    'scripts/ciPlan.ts',
  ])
    assert.equal(isFidelityInput(path, imports), false, path)
})

void test('the backend packages count as fidelity inputs, as web imports them by package name', () => {
  const imports = scriptInputs(readRepo, starts)
  for (const path of ['contract/src/workspaces.ts', 'server/src/client.ts', 'server/package.json', 'e2e/fakeAgent.ts'])
    assert.equal(isFidelityInput(path, imports), true, path)
})
