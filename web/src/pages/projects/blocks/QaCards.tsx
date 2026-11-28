// The QA items on the phone (M06): a card for each item with the title, the repository and the work's ID in
// mono, the status and worktree, the comment count when there is one, and the row's button at the end. Props only.
import type { QaItem } from '@bridge/contract'
import { ChatIcon, StatusPill } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import { QaAction } from './QaAction.tsx'
import { QaWorktreeMark } from './QaWorktreeMark.tsx'
import { type QaWords, statusTones, workId } from './qaRow.ts'

const list = css({ display: 'flex', flexDirection: 'column' })
const card = css({
  display: 'flex',
  alignItems: 'center',
  gap: '12',
  py: '12',
  px: '4',
  '&:not(:last-child)': { borderBottomWidth: 'default', borderColor: 'border.default' },
})
const text = css({ display: 'flex', flexDirection: 'column', gap: '4', flex: '1', minW: '[0]' })
const title = css({ textStyle: 'body', color: 'fg.default', lineClamp: '3' })
const meta = css({ truncate: true, textStyle: 'monoSm', color: 'fg.muted' })
const pills = css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8' })
const count = css({ display: 'inline-flex', alignItems: 'center', gap: '4', textStyle: 'small', color: 'fg.muted' })

export type QaCardsProps = {
  rows: QaItem[]
  words: QaWords
}

export function QaCards({ rows, words }: QaCardsProps) {
  return (
    <ul className={list}>
      {rows.map((row) => (
        <li key={row.issue} className={card}>
          <div className={text}>
            <span className={title}>{row.title}</span>
            <span className={meta}>{[row.repository, workId(row)].filter((p) => p !== null).join(' · ')}</span>
            <span className={pills}>
              <StatusPill label={words.qaStatuses[row.status]} tone={statusTones[row.status]} />
              <QaWorktreeMark worktree={row.worktree} label={words.qaWorktrees[row.worktree]} />
            </span>
            {row.comments === 0 ? null : (
              <span className={count}>
                <ChatIcon size="12" />
                {row.comments}
              </span>
            )}
          </div>
          <QaAction row={row} words={words.qaTools} touch />
        </li>
      ))}
    </ul>
  )
}
