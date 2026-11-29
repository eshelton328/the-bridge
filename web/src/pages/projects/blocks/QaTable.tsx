// One QA table (R4; D06, T06, T06b, M06) on the library DataTable: the work (its title over the PR number or
// issue ID), the repository, status, worktree, comments and the age of the ask. A tablet hides Repository, Comments
// and Asked and puts the
// repository before the work's ID. On the phone each row is a card: the title, the repository and the work's ID, the
// status and worktree, and the comment count when there is one. The caller sorts and pages the rows. Props only.
import type { QaItem } from '@bridge/contract'
import {
  ChatIcon,
  DataTable,
  type DataTableCard,
  type DataTableColumn,
  type DataTableSort,
  DataTableTitle,
  type PagerProps,
  StatusPill,
} from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { QaWorktreeMark } from './QaWorktreeMark.tsx'
import { type QaWords, qaAge, statusTones, workId } from './qaRow.ts'

const mono = css({ textStyle: 'mono', color: 'fg.muted', whiteSpace: 'nowrap' })
const muted = css({ textStyle: 'small', color: 'fg.muted', whiteSpace: 'nowrap' })
const count = css({ display: 'inline-flex', alignItems: 'center', gap: '4', textStyle: 'small', color: 'fg.muted' })
const detail = css({ textStyle: 'monoSm' })
const srOnly = css({ srOnly: true })

/** The table's columns: the desktop's six, of which a tablet hides Repository, Comments and Asked. */
function columns(words: QaWords, wide: boolean, readAt: string | undefined): DataTableColumn<QaItem>[] {
  const t = words.qaTools
  const heads = t.heads
  return [
    {
      id: 'work',
      header: heads.work,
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
      header: heads.repository,
      sortable: true,
      tablet: 'hide',
      cell: (row) => <span className={mono}>{row.repository ?? '–'}</span>,
    },
    {
      id: 'status',
      header: heads.status,
      sortable: true,
      cell: (row) => <StatusPill label={words.qaStatuses[row.status]} tone={statusTones[row.status]} />,
    },
    {
      id: 'worktree',
      header: heads.worktree,
      sortable: true,
      cell: (row) => <QaWorktreeMark worktree={row.worktree} label={words.qaWorktrees[row.worktree]} />,
    },
    {
      id: 'comments',
      header: heads.comments,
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
      header: heads.asked,
      sortable: true,
      sortFirst: 'desc',
      tablet: 'hide',
      cell: (row) => <span className={muted}>{qaAge(row, readAt, t.ago) ?? '–'}</span>,
    },
  ]
}

/** A row as a phone card (M06 259:144). */
function card(words: QaWords) {
  return (row: QaItem): DataTableCard => ({
    title: row.title,
    detail: row.repository === null ? workId(row) : `${row.repository} · ${workId(row)}`,
    meta: (
      <>
        <StatusPill label={words.qaStatuses[row.status]} tone={statusTones[row.status]} />
        <QaWorktreeMark worktree={row.worktree} label={words.qaWorktrees[row.worktree]} />
      </>
    ),
    // The icon is hidden from assistive tech, so the card says what the number counts.
    foot:
      row.comments === 0 ? undefined : (
        <span className={count}>
          <ChatIcon size="12" />
          {row.comments}
          <span className={srOnly}>{` ${words.qaTools.heads.comments}`}</span>
        </span>
      ),
  })
}

export type QaTableProps = {
  label: string
  rows: QaItem[]
  words: QaWords
  layout: Viewport
  readAt?: string | undefined
  sort: DataTableSort
  onSortChange: (sort: DataTableSort) => void
  pager: Omit<PagerProps, 'size'>
  /** A press on a row opens its QA item's page (bridge-inbox wires it); without it a row opens nothing. */
  onOpen?: ((issue: string) => void) | undefined
}

export function QaTable({ label, rows, words, layout, readAt, sort, onSortChange, pager, onOpen }: QaTableProps) {
  return (
    <DataTable
      label={label}
      rows={rows}
      rowKey={(row) => row.issue}
      columns={columns(words, layout === 'desktop', readAt)}
      sort={sort}
      onSortChange={onSortChange}
      onRowSelect={
        onOpen === undefined
          ? undefined
          : (row) => {
              onOpen(row.issue)
            }
      }
      card={card(words)}
      pager={pager}
      layout={layout}
    />
  )
}
