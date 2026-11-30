// One QA table (R4 to R6; D06, T06, T06b, M06) on the library DataTable: the work (its title over the PR number or
// issue ID), the repository, status, worktree, comments and the age of the ask, with the row's Launch, Stop or Open
// at the end. A tablet hides Repository, Comments and Asked and puts the repository before the work's ID. On the
// phone each row is a card (M06): the title, the repository and the work's ID, the status and worktree, and the
// comment count when there is one. The caller sorts and pages the rows. Props only.
import type { QaItem, QaPhase } from '@bridge/contract'
import {
  ChatIcon,
  DataTable,
  type DataTableCard,
  type DataTableColumn,
  type DataTableShare,
  type DataTableSort,
  DataTableTitle,
  type PagerProps,
  StatusPill,
} from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { QaAction } from './QaAction.tsx'
import { QaWorktreeMark } from './QaWorktreeMark.tsx'
import { type QaWords, qaAge, statusTones, workId } from './qaRow.ts'

const mono = css({ textStyle: 'mono', color: 'fg.muted', whiteSpace: 'nowrap' })
const muted = css({ textStyle: 'small', color: 'fg.muted', whiteSpace: 'nowrap' })
const count = css({ display: 'inline-flex', alignItems: 'center', gap: '4', textStyle: 'small', color: 'fg.muted' })
const detail = css({ textStyle: 'monoSm' })
const srOnly = css({ srOnly: true })
// M06 cuts each part of a long repository and ID line on one line ("component-library-1… · #3…"), where a card's
// detail wraps: each part shrinks with its width and ends with an ellipsis.
const cardDetail = css({ display: 'flex', minW: '[0]', whiteSpace: 'nowrap' })
const cardPart = css({ truncate: true, minW: '[0]' })
const cardDot = css({ flexShrink: '0', whiteSpace: 'pre' })
// A long work title and its line wrap in the Work column, where the frames cut them (T06 deviations.md): a cut
// text has no way to show the rest. A grid track of minmax(0, 1fr) keeps the title's full width out of the table's
// column sizing, so the title wraps where the Work column ends.
const work = css({ display: 'grid', gridTemplateColumns: '[minmax(0, 1fr)]' })

// Each column's part of the table width in percent, as the frames draw each table (file yJaVpShE9RVoQwUeUBnMQ4):
// Before merge D06 256:159 and T06 258:106, After merge D06 256:343 and T06 258:247. A tablet hides the columns
// with no tablet share.
const shares = {
  beforeMerge: {
    work: { desktop: 34, tablet: 37 },
    repository: { desktop: 17 },
    status: { desktop: 13, tablet: 24 },
    worktree: { desktop: 9, tablet: 16 },
    comments: { desktop: 8 },
    asked: { desktop: 8 },
    action: { desktop: 11, tablet: 23 },
  },
  afterMerge: {
    work: { desktop: 32, tablet: 38 },
    repository: { desktop: 12 },
    status: { desktop: 13, tablet: 21 },
    worktree: { desktop: 11, tablet: 17 },
    comments: { desktop: 10 },
    asked: { desktop: 9 },
    action: { desktop: 13, tablet: 24 },
  },
} satisfies Record<QaPhase, Record<string, DataTableShare>>

/** The table's columns: the desktop's seven, of which a tablet hides Repository, Comments and Asked. */
function columns(words: QaWords, phase: QaPhase, wide: boolean, readAt: string | undefined): DataTableColumn<QaItem>[] {
  const t = words.qaTools
  const share = shares[phase]
  return [
    {
      id: 'work',
      share: share.work,
      header: t.heads.work,
      width: 'fill',
      sortable: true,
      cell: (row) => (
        <div className={work} data-figma="qa · work title">
          <DataTableTitle
            title={row.title}
            detail={
              <span className={detail}>
                {wide || row.repository === null ? workId(row) : `${row.repository} · ${workId(row)}`}
              </span>
            }
          />
        </div>
      ),
    },
    {
      id: 'repository',
      share: share.repository,
      header: t.heads.repository,
      sortable: true,
      tablet: 'hide',
      cell: (row) => <span className={mono}>{row.repository ?? '–'}</span>,
    },
    {
      id: 'status',
      share: share.status,
      header: t.heads.status,
      sortable: true,
      cell: (row) => <StatusPill label={words.qaStatuses[row.status]} tone={statusTones[row.status]} />,
    },
    {
      id: 'worktree',
      share: share.worktree,
      header: t.heads.worktree,
      sortable: true,
      cell: (row) => <QaWorktreeMark worktree={row.worktree} label={words.qaWorktrees[row.worktree]} />,
    },
    {
      id: 'comments',
      share: share.comments,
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
      share: share.asked,
      header: t.heads.asked,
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
    detail: (
      <span className={cardDetail} data-figma="qa · card detail">
        {row.repository === null ? null : (
          <>
            <span className={cardPart}>{row.repository}</span>
            <span className={cardDot}> · </span>
          </>
        )}
        <span className={cardPart}>{workId(row)}</span>
      </span>
    ),
    meta: (
      <>
        <StatusPill label={words.qaStatuses[row.status]} tone={statusTones[row.status]} />
        <QaWorktreeMark worktree={row.worktree} label={words.qaWorktrees[row.worktree]} />
      </>
    ),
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
  phase: QaPhase
  rows: QaItem[]
  words: QaWords
  layout: Viewport
  readAt?: string | undefined
  sort: DataTableSort
  onSortChange: (sort: DataTableSort) => void
  pager: Omit<PagerProps, 'size'>
  /** A press on a row opens its QA item's page; without it a row opens nothing. */
  onOpen?: ((issue: string) => void) | undefined
  /** Issues whose Launch or Stop request is currently in flight. */
  busyIssues?: ReadonlySet<string> | undefined
  onLaunch?: ((issue: string) => void) | undefined
  onStop?: ((issue: string) => void) | undefined
  /** The ID of the line that says why Launch and Stop are off on fixtures. */
  offNote?: string | undefined
}

export function QaTable({
  label,
  phase,
  rows,
  words,
  layout,
  readAt,
  sort,
  onSortChange,
  pager,
  onOpen,
  busyIssues,
  onLaunch,
  onStop,
  offNote,
}: QaTableProps) {
  const wide = layout === 'desktop'
  return (
    <DataTable
      label={label}
      rows={rows}
      rowKey={(row) => row.issue}
      columns={columns(words, phase, wide, readAt)}
      sort={sort}
      onSortChange={onSortChange}
      onRowSelect={
        onOpen === undefined
          ? undefined
          : (row) => {
              onOpen(row.issue)
            }
      }
      rowAction={(row) => (
        <QaAction
          row={row}
          words={words.qaTools}
          touch={!wide}
          busy={busyIssues?.has(row.issue) === true}
          onLaunch={onLaunch}
          onStop={onStop}
          offNote={offNote}
        />
      )}
      actionLabel={words.qaTools.heads.action}
      actionShare={shares[phase].action}
      card={card(words)}
      pager={pager}
      layout={layout}
    />
  )
}
