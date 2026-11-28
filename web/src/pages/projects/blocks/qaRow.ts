// What the QA tables and cards draw for one item (R4, R6): the work's second line, the status pill's tone, the
// age of the ask and the row's button. Props-only helpers for QaTable and QaCards.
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

/** "40 min ago", "2 h ago" or "1 d ago" from `readAt`; null with no ask or no read time. */
export function qaAge(row: QaItem, readAt: string | undefined, ago: QaWords['qaTools']['ago']): string | null {
  if (row.askedAt === null || readAt === undefined) return null
  const minutes = Math.max(0, Math.floor((Date.parse(readAt) - Date.parse(row.askedAt)) / 60_000))
  if (minutes < 60) return `${String(minutes)} ${ago.minutes}`
  if (minutes < 24 * 60) return `${String(Math.floor(minutes / 60))} ${ago.hours}`
  return `${String(Math.floor(minutes / (24 * 60)))} ${ago.days}`
}

/** The row's button: Open after merge, Stop while the worktree runs or starts, else Launch (off when blocked). */
export function qaAction(row: QaItem): 'open' | 'stop' | 'launch' {
  if (row.phase === 'afterMerge') return 'open'
  return row.worktree === 'running' || row.worktree === 'starting' ? 'stop' : 'launch'
}
