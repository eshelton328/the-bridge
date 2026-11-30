// The Architecture tab (f-008 increment two, R9, R10, R14, R15, R16): the
// scope chips (System, then each repository), and the shown scope's title,
// caption and drawn diagram: the library's ArchitectureDiagram with the boxes
// of `layoutOf`, its legend and the hidden lists of its parts, boundaries and
// arrows. Regenerate (R12) starts a run, off while one goes. A repository's
// Stack groups its package.json badges; the System scope's Parts panel lists the
// diagram's parts (`ArchitectureParts`). Each column is an `ArchitectureSection`:
// an h2 head (the scope's title with Regenerate, Parts with its count, Stack with
// its source) over its panel. Props only.
import { ArchitectureDiagram, Button, FilterChips, RefreshIcon } from '@eshelton328/component-library-1701'
import { systemScope } from '@bridge/contract'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { layoutOf } from '../../../lib/architectureLayout.ts'
import type { ProjectArchitecture, ProjectPageWords } from '../types.ts'
import { ArchitectureParts } from './ArchitectureParts.tsx'
import { ArchitectureSection } from './ArchitectureSection.tsx'
import { ArchitectureStack } from './ArchitectureStack.tsx'
import { useWideCards } from './useWideCards.ts'

const tab = css({ display: 'flex', flexDirection: 'column', gap: '20', pt: '12' })
const body = {
  desktop: css({
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)',
    gap: '20',
    alignItems: 'start',
  }),
  // The frames draw 28 on a tablet; no spacing token has 28, so 24, as ProjectDetail's top.
  tablet: css({ display: 'flex', flexDirection: 'column', gap: '24' }),
  phone: css({ display: 'flex', flexDirection: 'column', gap: '20' }),
} as const satisfies Record<Viewport, string>
const line = css({ textStyle: 'small', color: 'fg.muted', px: '10', py: '6' })

/** The words the tab draws. */
type ArchitectureWords = Pick<ProjectPageWords, 'arch'>

export type ArchitectureViewProps = {
  architecture: ProjectArchitecture
  words: ArchitectureWords
  layout: Viewport
  /** Shows another scope (`?scope=`). */
  onScopeChange?: ((scope: string) => void) | undefined
  /** Starts a run of the shown scope's diagram (R12); with none, no Regenerate shows. */
  onRegenerate?: (() => void) | undefined
}

export function ArchitectureView({ architecture, words, layout, onScopeChange, onRegenerate }: ArchitectureViewProps) {
  const [ref, wide] = useWideCards()
  const { arch } = words
  const { model } = architecture
  const drawing = model === null ? null : layoutOf(model)
  const chips =
    architecture.chips.length === 0 ? null : (
      <FilterChips
        label={arch.chips}
        items={architecture.chips}
        value={[architecture.scope]}
        multiple={false}
        size={layout === 'phone' ? 'phone' : 'compact'}
        wrap={layout === 'phone'}
        onValueChange={([next]) => {
          if (next !== undefined && next !== architecture.scope) onScopeChange?.(next)
        }}
      />
    )
  if (architecture.notRead !== undefined)
    return (
      <div ref={ref} className={tab}>
        {chips}
        <p role="status" className={line}>
          {architecture.notRead}
        </p>
      </div>
    )
  const stack = model?.stack ?? []
  const system = architecture.scope === systemScope
  const repositories = architecture.chips.flatMap((c) => (c.value === systemScope ? [] : [c.value]))
  const bodyLayout: Viewport = layout === 'tablet' && wide ? 'desktop' : layout
  return (
    <div ref={ref} className={tab} data-figma="architecture tab">
      {chips}
      <div className={body[bodyLayout]}>
        <ArchitectureSection
          title={architecture.title}
          layout={layout}
          action={
            onRegenerate === undefined ? undefined : (
              <Button
                variant="secondary"
                size={layout === 'desktop' ? 'md' : 'lg'}
                disabled={architecture.running}
                onClick={onRegenerate}
              >
                <RefreshIcon />
                {arch.regenerate}
              </Button>
            )
          }
        >
          {architecture.notRegenerated === undefined ? null : (
            <p role="status" className={line}>
              {architecture.notRegenerated}
            </p>
          )}
          {architecture.failed === undefined || architecture.running ? null : (
            <p role="status" className={line}>
              {architecture.failed}
            </p>
          )}
          {architecture.running ? (
            <p role="status" className={line}>
              {arch.running}
            </p>
          ) : null}
          {drawing === null ? (
            <p className={line}>{arch.none}</p>
          ) : (
            <ArchitectureDiagram
              title={architecture.title}
              caption={architecture.caption ?? undefined}
              width={drawing.width}
              height={drawing.height}
              parts={drawing.parts}
              boundaries={drawing.boundaries}
              arrows={drawing.arrows}
              scrollHint={arch.scrollHint}
            />
          )}
        </ArchitectureSection>
        {stack.length === 0 ? null : (
          <ArchitectureStack stack={stack} title={arch.stack} source={arch.stackSource} layout={layout} />
        )}
        {!system || model === null ? null : (
          <ArchitectureSection title={arch.parts} count={model.parts.length} layout={layout}>
            <ArchitectureParts
              parts={model.parts}
              repositories={repositories}
              layout={layout}
              onScopeChange={onScopeChange}
            />
          </ArchitectureSection>
        )}
      </div>
    </div>
  )
}
