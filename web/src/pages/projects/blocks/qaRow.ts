// What the QA tables draw for one item (R4): the work's second line and the status pill's tone. Props-only helpers
// for QaTable.
import type { QaItem, QaStatus } from '@bridge/contract'
import type { ProjectPageWords } from '../types.ts'

export type QaWords = Pick<ProjectPageWords, 'qaGroups' | 'noQa' | 'qaStatuses' | 'qaWorktrees' | 'qaTools'>

/** The status pill's tone: the owner's turn, a fault or done. */
export const statusTones = {
  waiting: 'needsYou',
  changesRequested: 'danger',
  ciFailing: 'danger',
  approved: 'done',
} as const satisfies Record<QaStatus, string>

/** The pull request ("#273") before merge, the issue ID after it. */
export const workId = (row: QaItem) =>
  row.pr === null || row.phase === 'afterMerge' ? row.issue : `#${String(row.pr)}`
