// Tests for sealGraph.ts: Storybook's module graph against a frame's
// review seal inputs. Run with `pnpm test:scripts`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { graphPath, graphProblem, storyEdges, storyGraphFiles, unhashedPaths, unmappedPaths } from './sealGraph.ts'

const root = '/repo'

const known = new Set([
  'web/src/pages/settings/screens/SettingsScreen.stories.tsx',
  'web/src/pages/projects/screens/ProjectsScreen.stories.tsx',
  'web/src/blocks/Frame.tsx',
  'web/src/blocks/Projects.tsx',
  'web/.storybook/preview.tsx',
  'web/src/theme.css',
  'shared/src/index.ts',
])
const stats = {
  modules: [
    {
      id: './src/pages/settings/screens/SettingsScreen.stories.tsx',
      reasons: [{ moduleName: '/virtual:/stories.js' }],
    },
    {
      id: './src/pages/projects/screens/ProjectsScreen.stories.tsx',
      reasons: [{ moduleName: '/virtual:/stories.js' }],
    },
    {
      id: './src/blocks/Frame.tsx',
      reasons: [{ moduleName: './src/pages/settings/screens/SettingsScreen.stories.tsx' }],
    },
    { id: './../shared/src/index.ts', reasons: [{ moduleName: './src/blocks/Frame.tsx' }] },
    {
      id: './src/blocks/Projects.tsx',
      reasons: [{ moduleName: './src/pages/projects/screens/ProjectsScreen.stories.tsx' }],
    },
    { id: './src/theme.css?inline', reasons: [{ moduleName: './.storybook/preview.tsx' }] },
    { id: './.storybook/preview.tsx', reasons: [{ moduleName: '/virtual:/vite-app.js' }] },
    { id: './../node_modules/.pnpm/react/index.js', reasons: [{ moduleName: './src/blocks/Frame.tsx' }] },
  ],
}

void test('graphPath maps a relative, absolute or \\0 id to a repository file and leaves out the rest', () => {
  assert.deepEqual(graphPath('./../shared/src/index.ts', root, known), { kind: 'repo', path: 'shared/src/index.ts' })
  assert.deepEqual(graphPath('./src/theme.css?inline', root, known), { kind: 'repo', path: 'web/src/theme.css' })
  assert.deepEqual(graphPath('/repo/shared/src/index.ts', root, known), { kind: 'repo', path: 'shared/src/index.ts' })
  assert.deepEqual(graphPath('\0/repo/web/src/blocks/Frame.tsx?v=1', root, known), {
    kind: 'repo',
    path: 'web/src/blocks/Frame.tsx',
  })
  assert.deepEqual(graphPath('./../node_modules/.pnpm/react/index.js', root, known), { kind: 'outside' })
  assert.deepEqual(graphPath('/repo/node_modules/react/index.js', root, known), { kind: 'outside' })
  assert.deepEqual(graphPath('/virtual:/stories.js', root, known), { kind: 'outside' })
  assert.deepEqual(graphPath('/repository/shared/src/index.ts', root, known), { kind: 'outside' })
  assert.deepEqual(graphPath('/repo/server/src/app.ts', root, known), { kind: 'unmapped', path: 'server/src/app.ts' })
  assert.deepEqual(graphPath('./src/Gone.tsx', root, known), { kind: 'unmapped', path: 'web/src/Gone.tsx' })
})

void test('an absolute id of a story import is in the graph, and an unmapped repository path fails', () => {
  const abs = {
    modules: [
      ...stats.modules,
      { id: '/repo/shared/src/extra.ts', reasons: [{ moduleName: '/repo/web/src/blocks/Frame.tsx' }] },
      {
        id: '/repo/web/src/blocks/Frame.tsx',
        reasons: [{ moduleName: './src/pages/settings/screens/SettingsScreen.stories.tsx' }],
      },
      { id: '\0/repo/server/src/app.ts', reasons: [{ moduleName: './src/blocks/Frame.tsx' }] },
      { id: './styled-system/css/index.js', reasons: [{ moduleName: './src/blocks/Frame.tsx' }] },
      { id: './iframe.html', reasons: [{ moduleName: './iframe.html' }] },
    ],
  }
  const withExtra = new Set([...known, 'shared/src/extra.ts'])
  assert.ok(storyGraphFiles(storyEdges(abs), 'settings', root, withExtra).includes('shared/src/extra.ts'))
  const unmapped = unmappedPaths(storyEdges(abs), root, withExtra)
  assert.deepEqual(unmapped, ['server/src/app.ts', 'web/iframe.html', 'web/styled-system/css/index.js'])
  assert.deepEqual(unhashedPaths(unmapped, new Set(['web/styled-system/css/index.js'])), ['server/src/app.ts'])
})

void test("storyGraphFiles follows a page's stories and Storybook's config, not another page", () => {
  assert.deepEqual(storyGraphFiles(storyEdges(stats), 'settings', root, known), [
    'shared/src/index.ts',
    'web/.storybook/preview.tsx',
    'web/src/blocks/Frame.tsx',
    'web/src/pages/settings/screens/SettingsScreen.stories.tsx',
    'web/src/theme.css',
  ])
})

void test('graphProblem fails a graph file the inputs miss, and a graph with no story of the page', () => {
  const graph = storyGraphFiles(storyEdges(stats), 'settings', root, known)
  assert.equal(graphProblem(graph, graph, 'settings'), undefined)
  assert.match(
    graphProblem(
      graph,
      graph.filter((p) => p !== 'shared/src/index.ts'),
      'settings',
    ) ?? '',
    /does not hash: shared\/src\/index\.ts/,
  )
  assert.match(
    graphProblem(storyGraphFiles(storyEdges(stats), 'inbox', root, known), [], 'inbox') ?? '',
    /no story of inbox/,
  )
})

void test('storyEdges throws on a stats file of another shape', () => {
  assert.throws(() => storyEdges({ chunks: [] }))
  assert.throws(() => storyEdges({ modules: [{ name: 'x' }] }))
})
