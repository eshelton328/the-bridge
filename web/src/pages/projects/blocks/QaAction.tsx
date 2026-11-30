// A QA row's button (R6): Launch, Stop or Open, 28 high and 92 wide with a pointer, 36 high and 108 wide on touch.
// Open on an After merge row opens the served app (R10): a plain link to the app's root in a new tab, drawn with
// the library's `button` recipe as RepositoryHead's View on GitHub. The server has no launch or stop route yet, so
// Launch and Stop are off on every row until NCC-202 (a deviation of D06, T06, T06b and M06). Props only.
import type { QaItem } from '@bridge/contract'
import { Button, ExternalLinkIcon, PlayIcon, StopIcon } from '@eshelton328/component-library-1701'
import { css, cx } from '../../../../styled-system/css/index.js'
import { button } from '../../../../styled-system/recipes/index.js'
import { qaAction, type QaWords } from './qaRow.ts'

const width = { pointer: css({ w: 'shell.rowAction' }), touch: css({ w: 'shell.rowActionTouch' }) }

export type QaActionProps = {
  row: QaItem
  words: QaWords['qaTools']
  touch: boolean
  /** The ID of the line that says why Launch and Stop are off. */
  offNote?: string | undefined
}

export function QaAction({ row, words, touch, offNote }: QaActionProps) {
  const size = touch ? 'lg' : 'sm'
  const w = touch ? width.touch : width.pointer
  const action = qaAction(row)
  if (action === 'open')
    return (
      <a className={cx(button({ variant: 'secondary', size }), w)} href="/" target="_blank" rel="noopener">
        <ExternalLinkIcon />
        {words.open}
      </a>
    )
  if (action === 'stop')
    return (
      <Button variant="secondaryDanger" size={size} className={w} disabled aria-describedby={offNote}>
        <StopIcon />
        {words.stop}
      </Button>
    )
  return (
    <Button variant="secondary" size={size} className={w} disabled aria-describedby={offNote}>
      <PlayIcon />
      {words.launch}
    </Button>
  )
}
