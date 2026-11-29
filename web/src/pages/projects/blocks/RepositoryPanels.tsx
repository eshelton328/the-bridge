// The three panels under a repository card's stat tiles (d-135): Open PRs,
// CI jobs and Context drift, 20 apart: in three columns on the desktop (D02);
// on a wide tablet (T02b) Open PRs beside CI jobs, with Context drift across
// both under them; one over the other on a tablet in portrait or the phone (T02,
// M02).
// A panel the card has no data for is left out. Props only.
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectPageWords, RepositoryRow } from '../types.ts'
import { RepositoryDriftPanel } from './RepositoryDriftPanel.tsx'
import { RepositoryJobsPanel } from './RepositoryJobsPanel.tsx'
import { RepositoryPullsPanel } from './RepositoryPullsPanel.tsx'

const grid = {
  desktop: css({ display: 'grid', gridTemplateColumns: '[repeat(3, minmax(0, 1fr))]', gap: '20' }),
  wide: css({
    display: 'grid',
    gridTemplateColumns: '[repeat(2, minmax(0, 1fr))]',
    gap: '20',
    '& > [data-figma="repository panel · Context drift"]': { gridColumn: '[1 / -1]' },
  }),
  touch: css({ display: 'grid', gap: '20' }),
}

export type RepositoryPanelsProps = {
  row: RepositoryRow
  words: Pick<ProjectPageWords, 'repoPanels' | 'ci'>
  layout: Viewport
  /** The desktop's row (the desktop, and a tablet in landscape): CI run time is a tile. */
  wide: boolean
  /** Run check of the row's Context drift panel was pressed. */
  onRunDrift?: ((repo: string) => void) | undefined
  /** Opens a link in a new tab: an Open PR row's PR. */
  onLinkOpen?: ((url: string) => void) | undefined
}

export function RepositoryPanels({ row, words, layout, wide, onRunDrift, onLinkOpen }: RepositoryPanelsProps) {
  const { pulls, jobs, driftCheck } = row
  if (pulls === undefined && jobs === undefined && driftCheck === undefined) return null
  return (
    <div className={layout === 'desktop' ? grid.desktop : wide ? grid.wide : grid.touch} data-figma="repository panels">
      {pulls === undefined ? null : (
        <RepositoryPullsPanel pulls={pulls} words={words.repoPanels} layout={layout} onLinkOpen={onLinkOpen} />
      )}
      {jobs === undefined ? null : (
        <RepositoryJobsPanel
          jobs={jobs}
          runMinutes={row.ci?.runMinutes ?? null}
          words={words}
          layout={layout}
          wide={wide}
        />
      )}
      {driftCheck === undefined ? null : (
        <RepositoryDriftPanel
          check={driftCheck}
          words={words.repoPanels}
          layout={layout}
          onRun={
            onRunDrift === undefined
              ? undefined
              : () => {
                  onRunDrift(row.id)
                }
          }
        />
      )}
    </div>
  )
}
