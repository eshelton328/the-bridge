// One QA table on a desktop or tablet (R4 to R6; D06, T06, T06b) on the library DataTable: the work (its title over
// the PR number or issue ID), the repository, status, worktree, comments and the age of the ask, with the row's
// Launch, Stop or Open at the end. A tablet hides Repository, Comments and Asked and puts the repository before the
// work's ID. The caller sorts and pages the rows. Props only.
import type { QaItem } from '@bridge/contract'
import {
  ChatIcon,
  DataTable,
  type DataTableColumn,
  type DataTableSort,
  DataTableTitle,
  type PagerProps,
  StatusPill,
} from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import { QaAction } from './QaAction.tsx'
import { QaWorktreeMark } from './QaWorktreeMark.tsx'
import { type QaWords, qaAge, statusTones, workId } from './qaRow.ts'

const mono = css({ textStyle: 'monoSm', color: 'fg.muted', whiteSpace: 'nowrap' })
const muted = css({ textStyle: 'small', color: 'fg.muted', whiteSpace: 'nowrap' })
const count = css({ display: 'inline-flex', alignItems: 'center', gap: '4', textStyle: 'small', color: 'fg.muted' })
const detail = css({ textStyle: 'monoSm' })

/** The table's columns: the desktop's seven, of which a tablet hides Repository, Comments and Asked. */
function columns(words: QaWords, wide: boolean, readAt: string | undefined): DataTableColumn<QaItem>[] {
  const t = words.qaTools
  return [
    {
      id: 'work',
      header: t.heads.work,
      width: 'fill',
      sortable: true,
      cell: (row) => (
        <DataTableTitle
          title={row.title}
          detail={
            <span className={detail}>
              {wide || row.repository === null ? workId(row) : `${row.repository} · ${workId(row)}`}
            </span>
          }
        />
      ),
    },
    {
      id: 'repository',
      header: t.heads.repository,
      sortable: true,
      tablet: 'hide',
      cell: (row) => <span className={mono}>{row.repository ?? '–'}</span>,
    },
    {
      id: 'status',
      header: t.heads.status,
      sortable: true,
      cell: (row) => <StatusPill label={words.qaStatuses[row.status]} tone={statusTones[row.status]} />,
    },
    {
      id: 'worktree',
      header: t.heads.worktree,
      sortable: true,
      cell: (row) => <QaWorktreeMark worktree={row.worktree} label={words.qaWorktrees[row.worktree]} />,
    },
    {
      id: 'comments',
      header: t.heads.comments,
      tablet: 'hide',
      cell: (row) =>
        row.comments === 0 ? (
          <span className={muted}>–</span>
        ) : (
          <span className={count}>
            <ChatIcon size="12" />
            {row.comments}
          </span>
        ),
    },
    {
      id: 'asked',
      header: t.heads.asked,
      sortable: true,
      sortFirst: 'desc',
      tablet: 'hide',
      cell: (row) => <span className={muted}>{qaAge(row, readAt, t.ago) ?? '–'}</span>,
    },
  ]
}

export type QaTableProps = {
  label: string
  rows: QaItem[]
  words: QaWords
  layout: 'desktop' | 'tablet'
  readAt?: string | undefined
  sort: DataTableSort
  onSortChange: (sort: DataTableSort) => void
  pager: Omit<PagerProps, 'size'>
  /** A press on a row opens its QA item's page (bridge-inbox wires it); without it a row opens nothing. */
  onOpen?: ((issue: string) => void) | undefined
}

export function QaTable({ label, rows, words, layout, readAt, sort, onSortChange, pager, onOpen }: QaTableProps) {
  const wide = layout === 'desktop'
  return (
    <DataTable
      label={label}
      rows={rows}
      rowKey={(row) => row.issue}
      columns={columns(words, wide, readAt)}
      sort={sort}
      onSortChange={onSortChange}
      onRowSelect={
        onOpen === undefined
          ? undefined
          : (row) => {
              onOpen(row.issue)
            }
      }
      rowAction={(row) => <QaAction row={row} words={words.qaTools} touch={!wide} />}
      actionLabel={words.qaTools.heads.action}
      pager={pager}
      layout={layout}
    />
  )
}
