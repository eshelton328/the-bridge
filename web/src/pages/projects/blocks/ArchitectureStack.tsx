// A repository scope's Stack (f-008 increment two, R15): an `ArchitectureSection`
// "Stack" with "From package.json" at the head's end, as D04 draws it, and a
// group of `Badge`s for each package.json group. Props only.
import type { StackGroup } from '@bridge/contract'
import { Badge } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { ArchitectureSection } from './ArchitectureSection.tsx'

const group = css({ display: 'flex', flexDirection: 'column', gap: '6', px: '10', py: '6' })
const badges = css({ display: 'flex', flexWrap: 'wrap', gap: '4' })
const muted = css({ textStyle: 'small', color: 'fg.muted' })

export type ArchitectureStackProps = {
  stack: readonly StackGroup[]
  /** The head, "Stack", and its source line, "From package.json". */
  title: string
  source: string
  layout: Viewport
}

export function ArchitectureStack({ stack, title, source, layout }: ArchitectureStackProps) {
  return (
    <ArchitectureSection title={title} layout={layout} action={<span className={muted}>{source}</span>}>
      {stack.map((g) => (
        <section key={g.name} className={group} aria-label={g.name}>
          <span className={muted}>{g.name}</span>
          <div className={badges}>
            {g.badges.map((b) => (
              <Badge key={b} label={b} />
            ))}
          </div>
        </section>
      ))}
    </ArchitectureSection>
  )
}
