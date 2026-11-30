// Projects M06 (references/projects/M06, Figma yJaVpShE9RVoQwUeUBnMQ4 node 259:2, d-135): NCC-1701's page
// on the phone, on its QA tab. Its tab bar draws no Inbox count. Its rows are D06's; the other data is D10's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'
import { qaRows } from './qaTab.ts'

export const qaTabPhone = {
  title: "NCC-1701's page on the phone, on its QA tab",
  frames: [{ id: 'M06', node: '259:2', viewport: 'phone' }],
  data: { ...menuOpen.data, railBadge: 0, qa: qaRows },
  ui: { open: 'ncc-1701', tab: 'qa' },
} satisfies ScreenState<ProjectsData, ProjectsUi>
