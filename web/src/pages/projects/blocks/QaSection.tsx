// One QA group (R2 to R6; D06, T06, M06): its heading with the count, and Stop all before merge, over a Panel
// with the table (the cards on the phone) and the pager. The sort (Asked, newest first, by default) and the page
// are its own; a new sort or filter goes back to page 1. Props only.
import type { QaItem, QaPhase } from '@bridge/contract'
import { Button, type DataTableSort, PageHeader, Panel, StopIcon } from '@eshelton328/component-library-1701'
import { useId, useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { QaTable } from './QaTable.tsx'
import type { QaWords } from './qaRow.ts'

const column = css({ display: 'flex', flexDirection: 'column', gap: '16', minW: '[0]' })
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md', '& > *': { flex: '1' } }),
  touch: css({ display: 'flex', alignItems: 'center', minH: 'control.xl', '& > *': { flex: '1' } }),
}
// The reason Launch, Stop and Stop all are off, with its issue (brain fadac23): no frame draws it.
const offLine = css({ textStyle: 'small', color: 'fg.muted' })
const pageSizes = [10, 25, 50] as const
const statusOrder = ['waiting', 'changesRequested', 'ciFailing', 'approved']
const worktreeOrder = ['running', 'starting', 'failed', 'stopped', 'servedApp']

/** `rows` by `sort`: Asked by date, the others A to Z or in the pills' order, then turned for `desc`. */
function sorted(rows: QaItem[], sort: DataTableSort): QaItem[] {
  const by: Record<string, (a: QaItem, b: QaItem) => number> = {
    work: (a, b) => a.title.localeCompare(b.title),
    repository: (a, b) => (a.repository ?? '').localeCompare(b.repository ?? ''),
    status: (a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status),
    worktree: (a, b) => worktreeOrder.indexOf(a.worktree) - worktreeOrder.indexOf(b.worktree),
    asked: (a, b) => (a.askedAt ?? '').localeCompare(b.askedAt ?? ''),
  }
  const compare = by[sort.column] ?? by.asked
  if (compare === undefined) return rows
  return rows.toSorted((a, b) => (sort.dir === 'asc' ? compare(a, b) : compare(b, a)))
}

export type QaSectionProps = {
  phase: QaPhase
  rows: QaItem[]
  words: QaWords
  layout: Viewport
  readAt?: string | undefined
  /** The search and chips that filter `rows`; a change goes back to page 1. */
  filter?: string | undefined
  /** A press on a row opens its QA item's page. */
  onOpen?: ((issue: string) => void) | undefined
  busyIssues?: ReadonlySet<string> | undefined
  stopAllBusy?: boolean | undefined
  onLaunch?: ((issue: string) => void) | undefined
  onStop?: ((issue: string) => void) | undefined
  onStopAll?: (() => void) | undefined
}

export function QaSection({
  phase,
  rows,
  words,
  layout,
  readAt,
  filter,
  onOpen,
  busyIssues,
  stopAllBusy = false,
  onLaunch,
  onStop,
  onStopAll,
}: QaSectionProps) {
  const [sort, setSort] = useState<DataTableSort>({ column: 'asked', dir: 'desc' })
  const [page, setPage] = useState(1)
  const [filteredBy, setFilteredBy] = useState(filter)
  if (filter !== filteredBy) {
    setFilteredBy(filter)
    setPage(1)
  }
  const [pageSize, setPageSize] = useState<number>(pageSizes[0])
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const at = Math.min(page, pages)
  const shown = sorted(rows, sort).slice((at - 1) * pageSize, at * pageSize)
  const title = words.qaGroups[phase]
  const pager = {
    page: at,
    pageSize,
    total: rows.length,
    onPageChange: setPage,
    pageSizes,
    onPageSizeChange: (next: number) => {
      setPageSize(next)
      setPage(1)
    },
  }
  const touch = layout !== 'desktop'
  const offNoteId = useId()
  const before = phase === 'beforeMerge'
  const liveWired = onLaunch !== undefined || onStop !== undefined || onStopAll !== undefined
  const anyRunning = rows.some((r) => r.worktree === 'running' || r.worktree === 'starting')
  return (
    <section className={column} aria-label={title} data-figma={`qa · ${phase}`}>
      <div className={touch ? head.touch : head.desktop}>
        <PageHeader title={title} count={rows.length} level={2} size="pane">
          {phase === 'beforeMerge' ? (
            <Button
              variant="secondaryDanger"
              size={touch ? 'lg' : 'md'}
              disabled={!liveWired || stopAllBusy || !anyRunning}
              aria-describedby={!liveWired ? offNoteId : undefined}
              onClick={onStopAll}
            >
              <StopIcon />
              {words.qaTools.stopAll}
            </Button>
          ) : null}
        </PageHeader>
      </div>
      {before && !liveWired ? (
        <p id={offNoteId} className={offLine}>
          {words.qaTools.offLine}
        </p>
      ) : null}
      <Panel variant="section">
        <QaTable
          label={title}
          phase={phase}
          rows={shown}
          words={words}
          layout={layout}
          readAt={readAt}
          sort={sort}
          onSortChange={(next) => {
            setSort(next)
            setPage(1)
          }}
          pager={pager}
          onOpen={onOpen}
          busyIssues={busyIssues}
          onLaunch={onLaunch}
          onStop={onStop}
          offNote={before && !liveWired ? offNoteId : undefined}
        />
      </Panel>
    </section>
  )
}
