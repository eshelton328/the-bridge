// One QA table on a desktop or tablet (R4 to R6; D06, T06): a head that sorts by each column but Comments, then a
// row for each item with its work, status, worktree and button. The desktop adds Repository, Comments and Asked;
// the tablet puts the repository before the work's ID. Props only.
import type { QaItem } from '@bridge/contract'
import {
  ChatIcon,
  SortDescIcon,
  SortIcon,
  StatusPill,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@eshelton328/component-library-1701'
import { css, cx } from '../../../../styled-system/css/index.js'
import { QaAction } from './QaAction.tsx'
import { QaWorktreeMark } from './QaWorktreeMark.tsx'
import { type QaWords, qaAge, statusTones, workId } from './qaRow.ts'

/** A column the table sorts by. */
export type QaSortKey = 'work' | 'repository' | 'status' | 'worktree' | 'asked'

const box = css({
  borderWidth: 'default',
  borderColor: 'border.default',
  borderRadius: 'md',
  overflow: 'hidden',
  '& [data-slot=frame], & table': { w: '[100%]' },
  '& table': { tableLayout: 'fixed' },
  '& td': { verticalAlign: 'middle' },
})
// The columns' shares of the table as D06 (256:159) and T06 (258:106) draw them; a long title ends with an ellipsis.
const cols = {
  desktop: {
    work: css({ w: '[34%]' }),
    repository: css({ w: '[17%]' }),
    status: css({ w: '[13%]' }),
    worktree: css({ w: '[9%]' }),
    comments: css({ w: '[8%]' }),
    asked: css({ w: '[8%]' }),
    action: css({ w: '[11%]' }),
  },
  tablet: {
    work: css({ w: '[37%]' }),
    repository: undefined,
    status: css({ w: '[24%]' }),
    worktree: css({ w: '[16%]' }),
    comments: undefined,
    asked: undefined,
    action: css({ w: '[23%]' }),
  },
}
const nowrap = css({ whiteSpace: 'nowrap' })
const title = css({ truncate: true, textStyle: 'body', color: 'fg.default' })
const sub = css({ truncate: true, textStyle: 'monoSm', color: 'fg.muted' })
const mono = css({ textStyle: 'monoSm', color: 'fg.muted', whiteSpace: 'nowrap' })
const muted = css({ textStyle: 'small', color: 'fg.muted', whiteSpace: 'nowrap' })
const count = css({ display: 'inline-flex', alignItems: 'center', gap: '4', textStyle: 'small', color: 'fg.muted' })
const sortButton = css({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4',
  color: 'inherit',
  font: 'inherit',
  cursor: 'pointer',
  bg: 'transparent',
  border: 'none',
  p: '0',
})
const end = css({ textAlign: 'end' })

export type QaTableProps = {
  rows: QaItem[]
  words: QaWords
  wide: boolean
  readAt?: string | undefined
  sort: QaSortKey
  onSort: (key: QaSortKey) => void
}

export function QaTable({ rows, words, wide, readAt, sort, onSort }: QaTableProps) {
  const t = words.qaTools
  const c = cols[wide ? 'desktop' : 'tablet']
  const head = (key: QaSortKey) => (
    <TableHeaderCell
      className={cx(nowrap, c[key])}
      aria-sort={sort === key ? (key === 'asked' ? 'descending' : 'ascending') : undefined}
    >
      <button
        type="button"
        className={sortButton}
        onClick={() => {
          onSort(key)
        }}
      >
        {t.heads[key]}
        {sort === key && key === 'asked' ? <SortDescIcon size="12" /> : <SortIcon size="12" />}
      </button>
    </TableHeaderCell>
  )
  return (
    <div className={box}>
      <Table size="sm">
        <TableHead>
          <TableRow>
            {head('work')}
            {wide ? head('repository') : null}
            {head('status')}
            {head('worktree')}
            {wide ? <TableHeaderCell className={cx(nowrap, c.comments)}>{t.heads.comments}</TableHeaderCell> : null}
            {wide ? head('asked') : null}
            <TableCell className={c.action} />
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.issue}>
              <TableCell>
                <div className={title} data-figma="qa · work title">
                  {row.title}
                </div>
                <div className={sub}>
                  {wide || row.repository === null ? workId(row) : `${row.repository} · ${workId(row)}`}
                </div>
              </TableCell>
              {wide ? <TableCell className={mono}>{row.repository ?? '–'}</TableCell> : null}
              <TableCell className={nowrap}>
                <StatusPill label={words.qaStatuses[row.status]} tone={statusTones[row.status]} />
              </TableCell>
              <TableCell className={nowrap}>
                <QaWorktreeMark worktree={row.worktree} label={words.qaWorktrees[row.worktree]} />
              </TableCell>
              {wide ? (
                <TableCell className={nowrap}>
                  {row.comments === 0 ? (
                    <span className={muted}>–</span>
                  ) : (
                    <span className={count}>
                      <ChatIcon size="12" />
                      {row.comments}
                    </span>
                  )}
                </TableCell>
              ) : null}
              {wide ? <TableCell className={muted}>{qaAge(row, readAt, t.ago) ?? '–'}</TableCell> : null}
              <TableCell className={end}>
                <QaAction row={row} words={t} touch={!wide} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
