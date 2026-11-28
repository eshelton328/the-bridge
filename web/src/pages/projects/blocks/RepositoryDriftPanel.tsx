// A repository card's Context drift panel (R7, d-135): the heading with the
// last check's findings and Run check (secondary, its `RefreshIcon`, off and
// "Checking…" while `busy`), then the line of the check (when, and the
// snapshot's commit), a compact `ListRow` for each rule's group (its title,
// its paths in mono joined with " · ", "13 findings" in mono and a
// chevron; the phone shows no paths, as M02), and the lines of a check with no
// findings, of findings the server did not keep, or of a read or a run that
// missed. Without `onRun` (a state) Run check does nothing. Props only.
import { Button, ChevronRightIcon, ListRow, RefreshIcon, Stack } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectPageWords, RepositoryDriftCheck } from '../types.ts'
import { RepositoryPanel } from './RepositoryPanel.tsx'
import { fill } from './repositoryStats.ts'

// The lines start where the rows' text does: their 10 side, 4 with the phone's sides.
const line = {
  wide: css({ textStyle: 'small', color: 'fg.muted', px: '10' }),
  phone: css({ textStyle: 'small', color: 'fg.muted', px: '4' }),
}
const paths = css({ textStyle: 'monoSm', overflowWrap: 'anywhere' })
const end = css({ display: 'flex', alignItems: 'center', gap: '4', textStyle: 'monoSm', color: 'fg.muted' })

export type RepositoryDriftPanelProps = {
  check: RepositoryDriftCheck
  words: ProjectPageWords['repoPanels']
  layout: Viewport
  onRun?: (() => void) | undefined
}

export function RepositoryDriftPanel({ check, words, layout, onRun }: RepositoryDriftPanelProps) {
  const busy = check.busy === true
  const lineClass = layout === 'phone' ? line.phone : line.wide
  const run = (
    <span data-figma="button · Run check">
      <Button variant="secondary" size={layout === 'desktop' ? 'md' : 'lg'} disabled={busy} onClick={onRun}>
        <RefreshIcon />
        {busy ? words.running : words.run}
      </Button>
    </span>
  )
  return (
    <RepositoryPanel
      title={words.drift}
      count={check.total}
      layout={layout}
      action={run}
      busy={busy}
      figma="repository panel · Context drift"
    >
      {check.line === undefined ? null : <p className={lineClass}>{check.line}</p>}
      {check.groups.length === 0 ? null : (
        <Stack gap="0">
          {check.groups.map((group) => (
            <ListRow
              key={group.title}
              density="compact"
              padding={layout === 'phone' ? 'phoneSides' : undefined}
              title={group.title}
              meta={layout === 'phone' ? undefined : <span className={paths}>{group.paths.join(' · ')}</span>}
              trailing={
                <span className={end}>
                  {fill(group.count === 1 ? words.finding : words.findings, { n: String(group.count) })}
                  <ChevronRightIcon size="16" />
                </span>
              }
            />
          ))}
        </Stack>
      )}
      {check.listed === undefined ? null : <p className={lineClass}>{check.listed}</p>}
      {check.empty === undefined ? null : <p className={lineClass}>{check.empty}</p>}
      {check.notRead === undefined ? null : (
        <p role="status" className={lineClass}>
          {check.notRead}
        </p>
      )}
    </RepositoryPanel>
  )
}
