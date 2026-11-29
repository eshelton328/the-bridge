// The QA tab (f-008 increment three; D06, T06b, T06, M06): Before merge and After merge, each a QaSection with its
// table (a card for each row on the phone). A group with no item is not drawn. Props only.
import type { QaPhase } from '@bridge/contract'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectQa } from '../types.ts'
import { QaSection } from './QaSection.tsx'
import type { QaWords } from './qaRow.ts'

// D06 and T06 put each part 28 under the one above, which no spacing token has (LIBRARY_GAPS.md, Spacing 28).
const page = css({ display: 'flex', flexDirection: 'column', gap: '24', pt: '16' })
const line = css({ textStyle: 'small', color: 'fg.muted', px: '10', pt: '12' })
const phases: readonly QaPhase[] = ['beforeMerge', 'afterMerge']

export type QaListProps = {
  qa: ProjectQa
  words: QaWords
  layout: Viewport
}

export function QaList({ qa, words, layout }: QaListProps) {
  if (qa.notRead !== undefined)
    return (
      <p role="status" className={line}>
        {qa.notRead}
      </p>
    )
  if (qa.rows.length === 0) return <p className={line}>{words.noQa}</p>
  return (
    <div className={page}>
      {phases.map((phase) => {
        const rows = qa.rows.filter((r) => r.phase === phase)
        return rows.length === 0 ? null : (
          <QaSection key={phase} phase={phase} rows={rows} words={words} layout={layout} />
        )
      })}
    </div>
  )
}
