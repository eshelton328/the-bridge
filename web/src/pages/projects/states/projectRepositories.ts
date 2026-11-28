// Projects D02 (references/projects/D02, a PNG reference: Figma
// yJaVpShE9RVoQwUeUBnMQ4 node 219:2 "Desktop / Repositories", d-135):
// NCC-1701's page on the desktop, on its Repositories tab: a card for
// the-bridge and one for component-library-1701, each its head (name,
// Public, role, Architecture, View on GitHub) and its five stat tiles, with
// D02's numbers word for word. The Open PRs, CI jobs and Context drift panels
// are the next PR's (d-135 web PR 2). The other data is D10's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectRepositories, ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'

// D02's two repositories (nodes 219:126 to 219:197 and 219:378 to 219:446); the T02, T02b and M02 states share them.
const repositoryRows: ProjectRepositories = {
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
    },
  ],
}

export const projectRepositories = {
  title: "NCC-1701's page on the desktop, on its Repositories tab",
  frames: [{ id: 'D02', node: '219:2', viewport: 'desktop' }],
  data: { ...menuOpen.data, repositories: repositoryRows },
  ui: { open: 'ncc-1701', tab: 'repositories' },
} satisfies ScreenState<ProjectsData, ProjectsUi>
