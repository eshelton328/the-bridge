// A QA row's button (R6–R10): Launch, Stop or Open, 28 high and 92 wide with a pointer, 36 high and 108 wide on touch.
// Open on an After merge row opens the served app (R10); Launch/Stop call the live QA helper when wired, and stop
// propagation so pressing the button does not trigger row navigation. Props only.
import type { QaItem, QaLaunchBlock } from '@bridge/contract'
import { Button, ExternalLinkIcon, PlayIcon, StopIcon } from '@eshelton328/component-library-1701'
import { css, cx } from '../../../../styled-system/css/index.js'
import { button } from '../../../../styled-system/recipes/index.js'
import { qaAction, type QaWords } from './qaRow.ts'

const width = { pointer: css({ w: 'shell.rowAction' }), touch: css({ w: 'shell.rowActionTouch' }) }

const blockedReasons: Record<QaLaunchBlock, string> = {
  ciFailing: 'PR checks are failing',
  noPr: 'No pull request in QA check comment',
  noMethod: 'Repository has no launch method',
  noAsk: 'No QA check comment on this issue',
}

export type QaActionProps = {
  row: QaItem
  words: QaWords['qaTools']
  touch: boolean
  /** True while this row's Launch or Stop request is in flight. */
  busy?: boolean | undefined
  onLaunch?: ((issue: string) => void) | undefined
  onStop?: ((issue: string) => void) | undefined
  /** The ID of the line that says why Launch and Stop are off on fixtures. */
  offNote?: string | undefined
}

export function QaAction({ row, words, touch, busy = false, onLaunch, onStop, offNote }: QaActionProps) {
  const size = touch ? 'lg' : 'sm'
  const w = touch ? width.touch : width.pointer
  const action = qaAction(row)
  if (action === 'open')
    return (
      <a
        className={cx(button({ variant: 'secondary', size }), w)}
        href="/"
        target="_blank"
        rel="noopener"
        onClick={(e) => {
          e.stopPropagation()
        }}
      >
        <ExternalLinkIcon />
        {words.open}
      </a>
    )
  if (action === 'stop') {
    const disabled = busy || onStop === undefined
    return (
      <Button
        variant="secondaryDanger"
        size={size}
        className={w}
        disabled={disabled}
        aria-describedby={onStop === undefined ? offNote : undefined}
        onClick={(e) => {
          e.stopPropagation()
          onStop?.(row.issue)
        }}
      >
        <StopIcon />
        {words.stop}
      </Button>
    )
  }
  const blocked = row.launch.blocked
  const disabled = busy || onLaunch === undefined || blocked !== null
  return (
    <Button
      variant="secondary"
      size={size}
      className={w}
      disabled={disabled}
      title={blocked !== null ? blockedReasons[blocked] : undefined}
      aria-describedby={onLaunch === undefined ? offNote : undefined}
      onClick={(e) => {
        e.stopPropagation()
        onLaunch?.(row.issue)
      }}
    >
      <PlayIcon />
      {words.launch}
    </Button>
  )
}
