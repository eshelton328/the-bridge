// Projects T02b (references/projects/T02b, a PNG reference: Figma
// yJaVpShE9RVoQwUeUBnMQ4 node 220:2, d-135): "iPad mini landscape / Repositories":
// NCC-1701's page on an iPad in landscape, on its Repositories tab; at 1133 px
// the app draws the tablet layout.
// Its repositories, panels and words are D02's (projectRepositories.ts); its
// tab bar draws no Inbox count. The other data is D10's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'
import { repositoryRows } from './projectRepositories.ts'

export const projectRepositoriesTabletWide = {
  title: "NCC-1701's page on an iPad in landscape, on its Repositories tab",
  frames: [{ id: 'T02b', node: '220:2', viewport: 'tablet' }],
  data: { ...menuOpen.data, railBadge: 0, repositories: repositoryRows },
  ui: { open: 'ncc-1701', tab: 'repositories' },
} satisfies ScreenState<ProjectsData, ProjectsUi>
