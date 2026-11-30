// A QA row's worktree (R4): a pill with a dot while it runs, starts or failed, a ring and the word when it
// stopped, and the word alone on the served app. Props only.
import type { QaWorktree } from '@bridge/contract'
import { StatusPill } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'

const quiet = css({ display: 'inline-flex', alignItems: 'center', gap: '6', textStyle: 'small', color: 'fg.muted' })
const ring = css({
  w: '[token(spacing.6)]',
  h: '[token(spacing.6)]',
  borderRadius: 'full',
  borderWidth: 'default',
  borderColor: 'fg.muted',
  flexShrink: '0',
})
const tones = { running: 'working', starting: 'working', failed: 'danger' } as const

export type QaWorktreeMarkProps = {
  worktree: QaWorktree
  label: string
}

export function QaWorktreeMark({ worktree, label }: QaWorktreeMarkProps) {
  if (worktree === 'running' || worktree === 'starting' || worktree === 'failed')
    return <StatusPill label={label} tone={tones[worktree]} dot />
  return (
    <span className={quiet}>
      {worktree === 'stopped' ? <span className={ring} aria-hidden /> : null}
      {label}
    </span>
  )
}
