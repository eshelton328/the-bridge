// The Architecture tab's Parts panel (f-008 increment two, A2, NCC-210), beside
// the System diagram as D03, T03, T03b and M03 draw it: the heading with the
// count, and a `ListRow` for each part of the diagram in its order, its name
// over its `where` line in mono (`monoSm` on the desktop, `mono` on a tablet
// or phone, as the drift rows). A part of one of the project's repositories
// (`<repo>/<folder>` or `repo.<repo>`) has a chevron and opens that
// repository's scope; a part of no repository (the device, the proxy, an outer
// system) has none and opens nothing (NCC-221). Props only.
import type { ArchitecturePart } from '@bridge/contract'
import { ChevronRightIcon, ListRow, Panel, Stack } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'

const where = {
  desktop: css({ textStyle: 'monoSm', overflowWrap: 'anywhere' }),
  touch: css({ textStyle: 'mono', overflowWrap: 'anywhere' }),
}
const end = css({ display: 'flex', alignItems: 'center', color: 'fg.muted' })

/** The repository scope a part belongs to, or undefined for a part of no repository. */
function repositoryOf(part: Pick<ArchitecturePart, 'id'>, repositories: readonly string[]) {
  return repositories.find((r) => part.id === `repo.${r}` || part.id.startsWith(`${r}/`))
}

export type ArchitecturePartsProps = {
  /** The heading, "Parts". */
  title: string
  parts: readonly ArchitecturePart[]
  /** The project's repository scopes, which a part's row can open. */
  repositories: readonly string[]
  layout: Viewport
  /** Opens a repository's scope (`?scope=`). */
  onScopeChange?: ((scope: string) => void) | undefined
}

export function ArchitectureParts({ title, parts, repositories, layout, onScopeChange }: ArchitecturePartsProps) {
  return (
    <Panel title={title} meta={parts.length}>
      <Stack gap={layout === 'phone' ? '0' : '2'}>
        {parts.map((part) => {
          const repo = repositoryOf(part, repositories)
          return (
            <ListRow
              key={part.id}
              density={layout === 'desktop' ? 'compact' : 'default'}
              padding={layout === 'phone' ? 'phoneSides' : undefined}
              trailingAlign="center"
              title={part.name}
              meta={
                part.where === undefined ? undefined : (
                  <span className={layout === 'desktop' ? where.desktop : where.touch}>{part.where}</span>
                )
              }
              trailing={
                repo === undefined ? undefined : (
                  <span className={end}>
                    <ChevronRightIcon />
                  </span>
                )
              }
              onSelect={
                repo === undefined || onScopeChange === undefined
                  ? undefined
                  : () => {
                      onScopeChange(repo)
                    }
              }
            />
          )
        })}
      </Stack>
    </Panel>
  )
}
