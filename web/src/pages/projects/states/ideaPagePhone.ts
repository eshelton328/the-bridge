// Projects M09 (references/projects/M09, Figma yJaVpShE9RVoQwUeUBnMQ4 node
// 269:2, d-135): the page of the idea "Speech to text in the-bridge" on the phone.
// One column, as T09, with the kind and source on their own line.
// The idea and its words are D09's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { ideaPage, ideaPageUi } from './ideaPage.ts'

export const ideaPagePhone = {
  title: 'The page of the idea "Speech to text in the-bridge" on the phone',
  frames: [{ id: 'M09', node: '269:2', viewport: 'phone' }],
  data: ideaPage.data,
  ui: ideaPageUi,
} satisfies ScreenState<ProjectsData, ProjectsUi>
