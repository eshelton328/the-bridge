// Projects T06b (references/projects/T06b, Figma yJaVpShE9RVoQwUeUBnMQ4 node 257:2, d-135): NCC-1701's page
// on an iPad in landscape, on its QA tab; at 1133 px the app draws the tablet layout. Its tab bar draws no Inbox count. Its rows are D06's; the other data is D10's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'
import { qaRows } from './qaTab.ts'

export const qaTabTabletWide = {
  title: "NCC-1701's page on an iPad in landscape, on its QA tab",
  frames: [{ id: 'T06b', node: '257:2', viewport: 'tablet' }],
  data: { ...menuOpen.data, railBadge: 0, qa: qaRows },
  ui: { open: 'ncc-1701', tab: 'qa' },
} satisfies ScreenState<ProjectsData, ProjectsUi>
