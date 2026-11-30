// One column of the Architecture tab (f-008 increment two, NCC-210): an h2
// section head over a library Panel with no title of its own, as D03, T03, T03b
// and M03 draw "How the system works" with Regenerate at its end, "Parts" with
// its count and D04's "Stack" with "From package.json" at its end. The head is
// `PageHeader` at its pane size in a row 32 high (44 on touch), 10 over the
// Panel, as the repository panels draw theirs (LIBRARY_GAPS.md: Section heading
// 18/24). A region named by its title. Props only.
import { PageHeader, Panel } from '@eshelton328/component-library-1701'
import type { ReactNode } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'

const column = css({ display: 'flex', flexDirection: 'column', gap: '10', minW: '[0]' })
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md', '& > *': { flex: '1' } }),
  touch: css({ display: 'flex', alignItems: 'center', minH: 'control.xl', '& > *': { flex: '1' } }),
}

export type ArchitectureSectionProps = {
  title: string
  /** The count after the title, such as the number of parts. */
  count?: number | undefined
  layout: Viewport
  /** The end of the head: Regenerate, or the Stack's source line. */
  action?: ReactNode
  children: ReactNode
}

export function ArchitectureSection({ title, count, layout, action, children }: ArchitectureSectionProps) {
  return (
    <section className={column} aria-label={title}>
      <div className={layout === 'desktop' ? head.desktop : head.touch}>
        <PageHeader title={title} count={count} level={2} size="pane">
          {action}
        </PageHeader>
      </div>
      <Panel>{children}</Panel>
    </section>
  )
}
