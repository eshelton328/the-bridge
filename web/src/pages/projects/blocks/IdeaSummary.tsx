// An idea's summary in the Ideas table, on one line with an ellipsis, as D08 and T08 cut it. The row's button owns
// its tooltip (`owner`), so cut text takes no tab stop and stays under the row's cover: a press on it opens the idea.
// Props only.
import { TruncatedText } from '@eshelton328/component-library-1701'
import { useMemo, useRef } from 'react'
import { css } from '../../../../styled-system/css/index.js'

// A box of no width of its own, so a long summary never widens the Idea column past its share.
const cut = css({ display: 'block', w: '[0]', minW: '[100%]' })

export function IdeaSummary({ text }: { text: string }) {
  const boxRef = useRef<HTMLSpanElement>(null)
  // The row's button: DataTable names it with the cell's text (`aria-labelledby`).
  const owner = useMemo(
    () => ({
      get current() {
        return boxRef.current?.closest('tr')?.querySelector<HTMLElement>('button[aria-labelledby]') ?? null
      },
    }),
    [],
  )
  return (
    <span ref={boxRef} className={cut}>
      <TruncatedText owner={owner}>{text}</TruncatedText>
    </span>
  )
}
