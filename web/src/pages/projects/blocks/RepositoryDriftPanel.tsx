// A repository card's Context drift panel (R7, d-135): the heading with the
// last check's findings and Run check (secondary, its `RefreshIcon`, off and
// "Checking…" while `busy`), then the line of the check (when, and the
// snapshot's commit), a `ListRow` for each rule's group (compact on the
// desktop, as D02's 13/16 title; default on a tablet or phone, whose frames set
// the title 14/20 with 4 under it; the line 8 over the rows and the rows 2
// apart on the desktop and a tablet, as D02 and T02 221:270 have them) (its title,
// its paths in mono joined with " · ", a line breaking after a "/" inside a
// path as the frames' do, "13 findings" in mono and a 24 px
// chevron, centred on the row as the frames draw them; the phone shows no
// paths and sets the count under the title, the chevron alone at the end, as
// M02), and the lines of a check with no findings, of findings the server did not keep, or of a read or a run that
// missed. Without `onRun` (a state) Run check does nothing. Props only.
import { Button, ChevronRightIcon, ListRow, RefreshIcon, Stack } from '@eshelton328/component-library-1701'
import { Fragment } from 'react'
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
// The paths: 11 px on the desktop (D02 219:337), 12/16 on a tablet (T02 221:276, 475 wide on one line).
const paths = {
  desktop: css({ textStyle: 'monoSm', overflowWrap: 'anywhere' }),
  wide: css({ textStyle: 'mono', overflowWrap: 'anywhere' }),
}

/** The paths joined with " · ", with a break chance after each "/", so a long line breaks inside a path, as D02's do (219:351). */
function pathsOf(list: readonly string[]) {
  const text = list.join(' · ')
  const [first = '', ...rest] = text.split('/')
  // Each part is keyed by where its "/" sits in the text.
  const starts = rest.map((_, i) => first.length + rest.slice(0, i).reduce((n, part) => n + part.length + 1, 0))
  return [
    first,
    ...rest.map((part, i) => (
      <Fragment key={starts[i]}>
        /<wbr />
        {part}
      </Fragment>
    )),
  ]
}
// The count is Mono 12 on every frame (D02 219:341, T02 221:280, M02 222:277).
const count = css({ textStyle: 'mono', color: 'fg.muted' })
const end = css({ display: 'flex', alignItems: 'center', gap: '10', textStyle: 'mono', color: 'fg.muted' })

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
      gap={layout === 'phone' ? '4' : '8'}
      figma="repository panel · Context drift"
    >
      {check.line === undefined ? null : <p className={lineClass}>{check.line}</p>}
      {check.groups.length === 0 ? null : (
        <Stack gap={layout === 'phone' ? '0' : '2'}>
          {check.groups.map((group) => {
            const findings = fill(group.count === 1 ? words.finding : words.findings, { n: String(group.count) })
            const phone = layout === 'phone'
            return (
              <ListRow
                key={group.title}
                density={layout === 'desktop' ? 'compact' : 'default'}
                padding={layout === 'phone' ? 'phoneSides' : undefined}
                trailingAlign="center"
                title={group.title}
                meta={
                  phone ? (
                    <span className={count}>{findings}</span>
                  ) : (
                    <span className={layout === 'desktop' ? paths.desktop : paths.wide}>{pathsOf(group.paths)}</span>
                  )
                }
                trailing={
                  <span className={end}>
                    {phone ? null : findings}
                    <ChevronRightIcon />
                  </span>
                }
              />
            )
          })}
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
