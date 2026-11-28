// Projects D02 (references/projects/D02, a PNG reference: Figma
// yJaVpShE9RVoQwUeUBnMQ4 node 219:2 "Desktop / Repositories", d-135):
// NCC-1701's page on the desktop, on its Repositories tab: a card for
// the-bridge and one for component-library-1701, each its head (name,
// Public, role, Architecture, View on GitHub), its five stat tiles and its
// Open PRs, CI jobs and Context drift panels, with D02's numbers and words
// word for word. The other data is D10's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectRepositories, ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'

// D02's two repositories (nodes 219:126 to 219:368 and 219:378 to 219:597); the T02, T02b and M02 states share them.
export const repositoryRows: ProjectRepositories = {
  rows: [
    {
      id: 'the-bridge',
      role: 'The app: web, server and contract, a pnpm monorepo',
      github: { owner: 'eshelton328', name: 'the-bridge' },
      visibility: 'public',
      release: null,
      openPulls: 2,
      worktrees: 39,
      unread: [],
      ci: {
        runs: { green: 70, finished: 93 },
        runMinutes: 6.9,
        merge: { medianHours: 0.8, p90Hours: 4.9 },
        asOf: null,
      },
      drift: 17,
      // Nodes 219:202 to 219:232; the second title is node 219:226, whose
      // last word is the row's ⋯ button (the frame wraps it to two lines).
      pulls: {
        rows: [
          { title: 'Move the component library to 1.0.0-beta.133', number: 535, status: 'inReview' },
          { title: "Open a chat's actions from the home list on a hold or its ⋯", number: 273, status: 'inReview' },
        ],
      },
      // Nodes 219:236 to 219:312.
      jobs: {
        rows: [
          { name: 'test-unit (2/4)', minutes: 6.7 },
          { name: 'test-unit (3/4)', minutes: 6.1 },
          { name: 'test-unit (1/4)', minutes: 6 },
          { name: 'test-unit (4/4)', minutes: 5.8 },
          { name: 'fidelity (toolkit)', minutes: 4.6 },
          { name: 'fidelity (inbox)', minutes: 3.7 },
        ],
        more: 11,
        moreMinutes: 3.2,
        runs: 6,
      },
      // Nodes 219:316 to 219:368.
      driftCheck: {
        line: 'Checked in worktree lib-beta-133 · 9ddca96a.',
        total: 17,
        groups: [
          {
            title: 'Over the line limit',
            paths: ['web/src/pages/workspaces/AGENTS.md', 'server/src/adapters/AGENTS.md'],
            count: 13,
          },
          {
            title: 'Old pointer, not a link',
            paths: ['web/public/AGENTS.md', 'web/src/pages/workspaces/AGENTS.md'],
            count: 2,
          },
          {
            title: 'In a folder that needs none',
            paths: ['references/AGENTS.md', 'web/public/launch/AGENTS.md'],
            count: 2,
          },
        ],
      },
    },
    {
      id: 'component-library-1701',
      role: 'The component library and its Storybook',
      github: { owner: 'eshelton328', name: 'component-library-1701' },
      visibility: 'public',
      release: 'v1.0.0-beta.133',
      openPulls: 2,
      worktrees: 85,
      unread: [],
      ci: {
        runs: { green: 86, finished: 98 },
        runMinutes: 6.9,
        merge: { medianHours: 0.4, p90Hours: 1.4 },
        asOf: null,
      },
      drift: 4,
      // Nodes 219:451 to 219:477.
      pulls: {
        rows: [
          { title: 'Keep a pinned body on track when its footer grows', number: 359, status: 'ciFailed' },
          { title: 'Fade a thread line under the composer in a dock move', number: 357, status: 'draft' },
        ],
      },
      // Nodes 219:481 to 219:556.
      jobs: {
        rows: [
          { name: 'worktree', minutes: 6.9 },
          { name: 'package', minutes: 1.3 },
          { name: 'build', minutes: 0.8 },
          { name: 'secrets', minutes: 0.3 },
          { name: 'tokens', minutes: 0.1 },
          { name: 'test', minutes: 0.1 },
        ],
        more: 3,
        moreMinutes: 0.1,
        runs: 10,
      },
      // Nodes 219:560 to 219:597.
      driftCheck: {
        line: 'Checked in worktree r44-composite-replace · 8bf82ec.',
        total: 4,
        groups: [
          { title: 'Over the line limit', paths: ['src/shell/AGENTS.md', 'src/parts/AGENTS.md'], count: 3 },
          { title: 'Old pointer, not a link', paths: ['checks/fixtures/AGENTS.md'], count: 1 },
        ],
      },
    },
  ],
}

export const projectRepositories = {
  title: "NCC-1701's page on the desktop, on its Repositories tab",
  frames: [{ id: 'D02', node: '219:2', viewport: 'desktop' }],
  data: { ...menuOpen.data, repositories: repositoryRows },
  ui: { open: 'ncc-1701', tab: 'repositories' },
} satisfies ScreenState<ProjectsData, ProjectsUi>
