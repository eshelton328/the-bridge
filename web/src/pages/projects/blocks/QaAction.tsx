// A QA row's button (R6): Launch, Stop or Open, 28 high with a pointer and 36 on touch. Launch is off when
// the item cannot launch (R9). What each does is a later PR's (increment three PR 7). Props only.
import type { QaItem } from '@bridge/contract'
import { Button, ExternalLinkIcon, PlayIcon, StopIcon } from '@eshelton328/component-library-1701'
import { qaAction, type QaWords } from './qaRow.ts'

export type QaActionProps = {
  row: QaItem
  words: QaWords['qaTools']
  touch: boolean
}

export function QaAction({ row, words, touch }: QaActionProps) {
  const size = touch ? 'lg' : 'sm'
  const action = qaAction(row)
  if (action === 'stop')
    return (
      <Button variant="secondaryDanger" size={size}>
        <StopIcon />
        {words.stop}
      </Button>
    )
  if (action === 'open')
    return (
      <Button variant="secondary" size={size}>
        <ExternalLinkIcon />
        {words.open}
      </Button>
    )
  return (
    <Button variant="secondary" size={size} disabled={row.launch.blocked !== null}>
      <PlayIcon />
      {words.launch}
    </Button>
  )
}
