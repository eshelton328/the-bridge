// One panel of a repository card (d-135): its heading with its count, and
// any action at its end (Run check), over a library Panel, as the Overview's
// panels draw theirs: `PageHeader` at its pane size in a row 32 high (44 on
// touch), 10 over the Panel as D02, T02, T02b and M02 draw it (LIBRARY_GAPS.md:
// Section heading 18/24). The
// Panel fills its column, so the three panels of the desktop row are as tall
// as each other. Props only.
import { PageHeader, Panel, Stack } from '@eshelton328/component-library-1701'
import type { ReactNode } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'

const column = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '10',
  minW: '[0]',
  '& > :last-child': { flex: '1' },
})
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md', '& > *': { flex: '1' } }),
  touch: css({ display: 'flex', alignItems: 'center', minH: 'control.xl', '& > *': { flex: '1' } }),
}

export type RepositoryPanelProps = {
  title: string
  /** The heading's count; none when it was not read. */
  count?: number | undefined
  layout: Viewport
  /** The action at the heading's end, such as Run check. */
  action?: ReactNode
  /** Set while the panel's content is changing (a Run check). */
  busy?: boolean | undefined
  /** The panel's name in the frames, for the fidelity tools. */
  figma: string
  /** The space between the panel's parts: 4 unless the frame sets another (D02's and T02's drift line 8 over its groups, their CI note 10 under the bars, 221:264, 221:250). */
  gap?: '4' | '8' | '10' | undefined
  children: ReactNode
}

export function RepositoryPanel({
  title,
  count,
  layout,
  action,
  busy,
  figma,
  gap = '4',
  children,
}: RepositoryPanelProps) {
  return (
    // A group, not a region: each card draws the same three panels, and a landmark's name must be unique (axe landmark-unique).
    <div role="group" className={column} aria-label={title} aria-busy={busy} data-figma={figma}>
      <div className={layout === 'desktop' ? head.desktop : head.touch}>
        <PageHeader title={title} count={count} level={3} size="pane">
          {action}
        </PageHeader>
      </div>
      <Panel>
        <Stack gap={gap}>{children}</Stack>
      </Panel>
    </div>
  )
}
