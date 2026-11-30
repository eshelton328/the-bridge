// A repository card's Open PRs panel (d-135): its open PRs with their count,
// each a compact `ListRow` (title, "#535" and a `StatusPill` toned as the
// frames tone it: Passing green, Failing danger, Draft idle); the line with no PR, or
// of PRs not read. A live row (with its `url`) opens the PR on a press (NCC-208); the frames
// draw no chevron, so only the row's press state shows it. Over 10 PRs, the library
// `Pager` shows 10 at a time (the frames draw 2 and no pager). Props only.
import { ListRow, Pager, Stack, StatusPill } from '@eshelton328/component-library-1701'
import { useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectPageWords, RepositoryRow } from '../types.ts'
import { repositoryPullTones } from './pullTones.ts'
import { RepositoryPanel } from './RepositoryPanel.tsx'

// The line starts where the rows' text does: their 10 side, 4 with the phone's sides.
const line = {
  wide: css({ textStyle: 'small', color: 'fg.muted', px: '10' }),
  phone: css({ textStyle: 'small', color: 'fg.muted', px: '4' }),
}

export type RepositoryPullsPanelProps = {
  pulls: NonNullable<RepositoryRow['pulls']>
  words: ProjectPageWords['repoPanels']
  layout: Viewport
  /** Opens a link in a new tab. */
  onLinkOpen?: ((url: string) => void) | undefined
}

// The first of the library's own [10, 25, 50] (its Pager range reads "1–10 of 18"), as the Chats and Ideas panels start.
const pageSize = 10

export function RepositoryPullsPanel({ pulls, words, layout, onLinkOpen }: RepositoryPullsPanelProps) {
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(pulls.rows.length / pageSize))
  const at = Math.min(page, pages)
  const lineClass = layout === 'phone' ? line.phone : line.wide
  const notRead = pulls.notRead === true
  const opener = (url: string | undefined) =>
    url === undefined || onLinkOpen === undefined
      ? undefined
      : () => {
          onLinkOpen(url)
        }
  return (
    <RepositoryPanel
      title={words.pulls}
      count={notRead ? undefined : pulls.rows.length}
      layout={layout}
      figma="repository panel · Open PRs"
    >
      {pulls.rows.length === 0 ? null : (
        <Stack gap="0">
          {pulls.rows.slice((at - 1) * pageSize, at * pageSize).map((p) => (
            <ListRow
              key={p.number}
              density="compact"
              padding={layout === 'phone' ? 'phoneSides' : undefined}
              title={p.title}
              meta={`#${String(p.number)}`}
              trailing={<StatusPill label={words.statuses[p.status]} tone={repositoryPullTones[p.status]} dot />}
              onSelect={opener(p.url)}
            />
          ))}
        </Stack>
      )}
      {pulls.rows.length > pageSize ? (
        <Pager page={at} pageSize={pageSize} total={pulls.rows.length} onPageChange={setPage} size={layout} />
      ) : null}
      {notRead ? (
        <p role="status" className={lineClass}>
          {words.pullsNotRead}
        </p>
      ) : pulls.rows.length === 0 ? (
        <p className={lineClass}>{words.noPulls}</p>
      ) : null}
    </RepositoryPanel>
  )
}
