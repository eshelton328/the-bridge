// Tests for sealGraph.ts: Storybook's module graph against a frame's
// review seal inputs. Run with `pnpm test:scripts`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { graphPath, graphProblem, storyEdges, storyGraphFiles } from './sealGraph.ts'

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

void test('graphPath maps a Storybook id to a repository file and leaves out the rest', () => {
  assert.equal(graphPath('./../shared/src/index.ts', known), 'shared/src/index.ts')
  assert.equal(graphPath('./src/theme.css?inline', known), 'web/src/theme.css')
  assert.equal(graphPath('./../node_modules/.pnpm/react/index.js', known), undefined)
  assert.equal(graphPath('/virtual:/stories.js', known), undefined)
})

void test("storyGraphFiles follows a page's stories and Storybook's config, not another page", () => {
  assert.deepEqual(storyGraphFiles(storyEdges(stats), 'settings', known), [
    'shared/src/index.ts',
    'web/.storybook/preview.tsx',
    'web/src/blocks/Frame.tsx',
    'web/src/pages/settings/screens/SettingsScreen.stories.tsx',
    'web/src/theme.css',
  ])
})

void test('graphProblem fails a graph file the inputs miss, and a graph with no story of the page', () => {
  const graph = storyGraphFiles(storyEdges(stats), 'settings', known)
  assert.equal(graphProblem(graph, graph, 'settings'), undefined)
  assert.match(
    graphProblem(
      graph,
      graph.filter((p) => p !== 'shared/src/index.ts'),
      'settings',
    ) ?? '',
    /does not hash: shared\/src\/index\.ts/,
  )
  assert.match(graphProblem(storyGraphFiles(storyEdges(stats), 'inbox', known), [], 'inbox') ?? '', /no story of inbox/)
})

void test('storyEdges throws on a stats file of another shape', () => {
  assert.throws(() => storyEdges({ chunks: [] }))
  assert.throws(() => storyEdges({ modules: [{ name: 'x' }] }))
})
