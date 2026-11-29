// One QA table (R4; D06, T06, T06b, M06) on the library DataTable: the work (its title over the PR number or
// issue ID), the repository, status, worktree and comments. A tablet hides Repository and Comments and puts the
// repository before the work's ID. On the phone each row is a card: the title, the repository and the work's ID, the
// status and worktree, and the comment count when there is one. Props only.
import type { QaItem } from '@bridge/contract'
import {
  ChatIcon,
  DataTable,
  type DataTableCard,
  type DataTableColumn,
  DataTableTitle,
  StatusPill,
} from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { QaWorktreeMark } from './QaWorktreeMark.tsx'
import { type QaWords, statusTones, workId } from './qaRow.ts'

const mono = css({ textStyle: 'mono', color: 'fg.muted', whiteSpace: 'nowrap' })
const muted = css({ textStyle: 'small', color: 'fg.muted', whiteSpace: 'nowrap' })
const count = css({ display: 'inline-flex', alignItems: 'center', gap: '4', textStyle: 'small', color: 'fg.muted' })
const detail = css({ textStyle: 'monoSm' })
const srOnly = css({ srOnly: true })

/** The table's columns: the desktop's five, of which a tablet hides Repository and Comments. */
function columns(words: QaWords, wide: boolean): DataTableColumn<QaItem>[] {
  const heads = words.qaTools.heads
  return [
    {
      id: 'work',
      header: heads.work,
      width: 'fill',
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
      tablet: 'hide',
      cell: (row) => <span className={mono}>{row.repository ?? '–'}</span>,
    },
    {
      id: 'status',
      header: heads.status,
      cell: (row) => <StatusPill label={words.qaStatuses[row.status]} tone={statusTones[row.status]} />,
    },
    {
      id: 'worktree',
      header: heads.worktree,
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
}

export function QaTable({ label, rows, words, layout }: QaTableProps) {
  return (
    <DataTable
      label={label}
      rows={rows}
      rowKey={(row) => row.issue}
      columns={columns(words, layout === 'desktop')}
      card={card(words)}
      layout={layout}
    />
  )
}
