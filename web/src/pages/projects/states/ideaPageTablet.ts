// Projects T09 (references/projects/T09, Figma yJaVpShE9RVoQwUeUBnMQ4 node
// 268:2, d-135): the page of the idea "Speech to text in the-bridge" on an iPad in portrait.
// One column: the action card, the text, the questions and the links.
// The idea and its words are D09's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { ideaPage, ideaPageUi } from './ideaPage.ts'

export const ideaPageTablet = {
  title: 'The page of the idea "Speech to text in the-bridge" on an iPad in portrait',
  frames: [{ id: 'T09', node: '268:2', viewport: 'tablet' }],
  data: ideaPage.data,
  ui: ideaPageUi,
} satisfies ScreenState<ProjectsData, ProjectsUi>
