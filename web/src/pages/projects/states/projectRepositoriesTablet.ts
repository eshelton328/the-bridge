// Projects T02 (references/projects/T02, a PNG reference: Figma
// yJaVpShE9RVoQwUeUBnMQ4 node 221:2, d-135): "iPad mini / Repositories":
// NCC-1701's page on an iPad in portrait, on its Repositories tab: four stat
// tiles a card, and the three panels one over the other.
// Its repositories, panels and words are D02's (projectRepositories.ts); its
// tab bar draws no Inbox count. The other data is D10's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'
import { repositoryRows } from './projectRepositories.ts'

export const projectRepositoriesTablet = {
  title: "NCC-1701's page on an iPad in portrait, on its Repositories tab",
  frames: [{ id: 'T02', node: '221:2', viewport: 'tablet' }],
  data: { ...menuOpen.data, railBadge: 0, repositories: repositoryRows },
  ui: { open: 'ncc-1701', tab: 'repositories' },
} satisfies ScreenState<ProjectsData, ProjectsUi>
