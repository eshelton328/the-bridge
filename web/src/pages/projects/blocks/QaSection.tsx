// One QA group (R2 to R6; D06, T06, M06): its heading with the count, and Stop all before merge, over a Panel
// with the table (the cards on the phone) and the pager. The sort (Asked, newest first, by default) and the page
// are its own; a new sort goes back to page 1. Props only.
import type { QaItem, QaPhase } from '@bridge/contract'
import { Button, PageHeader, Pager, Panel, Stack, StopIcon } from '@eshelton328/component-library-1701'
import { useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { QaCards } from './QaCards.tsx'
import { type QaSortKey, QaTable } from './QaTable.tsx'
import type { QaWords } from './qaRow.ts'

const column = css({ display: 'flex', flexDirection: 'column', gap: '16', minW: '[0]' })
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md', '& > *': { flex: '1' } }),
  touch: css({ display: 'flex', alignItems: 'center', minH: 'control.xl', '& > *': { flex: '1' } }),
}
const pageSizes = [10, 25, 50] as const
const statusOrder = ['waiting', 'changesRequested', 'ciFailing', 'approved']
const worktreeOrder = ['running', 'starting', 'failed', 'stopped', 'servedApp']

/** `rows` by `key`: Asked newest first, the others A to Z or in the pills' order. */
function sorted(rows: QaItem[], key: QaSortKey): QaItem[] {
  const by: Record<QaSortKey, (a: QaItem, b: QaItem) => number> = {
    work: (a, b) => a.title.localeCompare(b.title),
    repository: (a, b) => (a.repository ?? '').localeCompare(b.repository ?? ''),
    status: (a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status),
    worktree: (a, b) => worktreeOrder.indexOf(a.worktree) - worktreeOrder.indexOf(b.worktree),
    asked: (a, b) => (b.askedAt ?? '').localeCompare(a.askedAt ?? ''),
  }
  return rows.toSorted(by[key])
}

export type QaSectionProps = {
  phase: QaPhase
  rows: QaItem[]
  words: QaWords
  layout: Viewport
  readAt?: string | undefined
}

export function QaSection({ phase, rows, words, layout, readAt }: QaSectionProps) {
  const [sort, setSort] = useState<QaSortKey>('asked')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(pageSizes[0])
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const at = Math.min(page, pages)
  const shown = sorted(rows, sort).slice((at - 1) * pageSize, at * pageSize)
  const title = words.qaGroups[phase]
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
      <Panel>
        <Stack gap="0">
          {layout === 'phone' ? (
            <QaCards rows={shown} words={words} />
          ) : (
            <QaTable
              rows={shown}
              words={words}
              wide={layout === 'desktop'}
              readAt={readAt}
              sort={sort}
              onSort={(key) => {
                setSort(key)
                setPage(1)
              }}
            />
          )}
          <Pager
            page={at}
            pageSize={pageSize}
            total={rows.length}
            onPageChange={setPage}
            pageSizes={pageSizes}
            onPageSizeChange={(next) => {
              setPageSize(next)
              setPage(1)
            }}
            size={layout}
          />
        </Stack>
      </Panel>
    </section>
  )
}
