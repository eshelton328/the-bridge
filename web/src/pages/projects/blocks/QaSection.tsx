// One QA group (R2 to R6; D06, T06, M06): its heading with the count, and Stop all before merge, over a Panel
// with the table (the cards on the phone) and the pager. The sort (Asked, newest first, by default) and the page
// are its own; a new sort goes back to page 1. Props only.
import type { QaItem, QaPhase } from '@bridge/contract'
import {
  Button,
  type DataTableSort,
  PageHeader,
  Pager,
  Panel,
  Stack,
  StopIcon,
} from '@eshelton328/component-library-1701'
import { useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { QaCards } from './QaCards.tsx'
import { QaTable } from './QaTable.tsx'
import type { QaWords } from './qaRow.ts'

const column = css({ display: 'flex', flexDirection: 'column', gap: '16', minW: '[0]' })
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md', '& > *': { flex: '1' } }),
  touch: css({ display: 'flex', alignItems: 'center', minH: 'control.xl', '& > *': { flex: '1' } }),
}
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
  /** A press on a row opens its QA item (bridge-inbox's page); none on the phone cards yet. */
  onOpen?: ((issue: string) => void) | undefined
}

export function QaSection({ phase, rows, words, layout, readAt, onOpen }: QaSectionProps) {
  const [sort, setSort] = useState<DataTableSort>({ column: 'asked', dir: 'desc' })
  const [page, setPage] = useState(1)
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
  return (
    <section className={column} aria-label={title} data-figma={`qa · ${phase}`}>
      <div className={touch ? head.touch : head.desktop}>
        <PageHeader title={title} count={rows.length} level={2} size="pane">
          {phase === 'beforeMerge' ? (
            <Button variant="secondaryDanger" size={touch ? 'lg' : 'md'}>
              <StopIcon />
              {words.qaTools.stopAll}
            </Button>
          ) : null}
        </PageHeader>
      </div>
      {layout === 'phone' ? (
        <Panel>
          <Stack gap="0">
            <QaCards rows={shown} words={words} />
            <Pager {...pager} size="phone" />
          </Stack>
        </Panel>
      ) : (
        <Panel variant="section">
          <QaTable
            label={title}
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
          />
        </Panel>
      )}
    </section>
  )
}
