// Projects T09b (references/projects/T09b, Figma yJaVpShE9RVoQwUeUBnMQ4 node
// 267:2, d-135): the page of the idea "Speech to text in the-bridge" on an iPad in landscape.
// At 1133 px the app draws the tablet layout, with the text and the side
// column beside it, as T09b draws them.
// The idea and its words are D09's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { ideaPage, ideaPageUi } from './ideaPage.ts'

export const ideaPageTabletWide = {
  title: 'The page of the idea "Speech to text in the-bridge" on an iPad in landscape',
  frames: [{ id: 'T09b', node: '267:2', viewport: 'tablet' }],
  data: ideaPage.data,
  ui: ideaPageUi,
} satisfies ScreenState<ProjectsData, ProjectsUi>
