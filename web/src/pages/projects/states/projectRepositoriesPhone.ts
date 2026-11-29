// Projects M02 (references/projects/M02, a PNG reference: Figma
// yJaVpShE9RVoQwUeUBnMQ4 node 222:2, d-135): "Phone / Repositories":
// NCC-1701's page on the phone, on its Repositories tab: the tiles two by two,
// GitHub for View on GitHub, the panels one over the other and no drift paths.
// Its repositories, panels and words are D02's (projectRepositories.ts); its
// tab bar draws no Inbox count. The other data is D10's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'
import { repositoryRows } from './projectRepositories.ts'

export const projectRepositoriesPhone = {
  title: "NCC-1701's page on the phone, on its Repositories tab",
  frames: [{ id: 'M02', node: '222:2', viewport: 'phone' }],
  data: { ...menuOpen.data, railBadge: 0, repositories: repositoryRows },
  ui: { open: 'ncc-1701', tab: 'repositories' },
} satisfies ScreenState<ProjectsData, ProjectsUi>
