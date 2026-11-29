// One QA group (R2 to R4; D06, T06, M06): its heading with the count over a Panel with the table, in the
// server's order (newest ask first). Props only.
import type { QaItem, QaPhase } from '@bridge/contract'
import { PageHeader, Panel } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { QaTable } from './QaTable.tsx'
import type { QaWords } from './qaRow.ts'

const column = css({ display: 'flex', flexDirection: 'column', gap: '16', minW: '[0]' })
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md', '& > *': { flex: '1' } }),
  touch: css({ display: 'flex', alignItems: 'center', minH: 'control.xl', '& > *': { flex: '1' } }),
}

export type QaSectionProps = {
  phase: QaPhase
  rows: QaItem[]
  words: QaWords
  layout: Viewport
}

export function QaSection({ phase, rows, words, layout }: QaSectionProps) {
  const title = words.qaGroups[phase]
  return (
    <section className={column} aria-label={title} data-figma={`qa · ${phase}`}>
      <div className={layout === 'desktop' ? head.desktop : head.touch}>
        <PageHeader title={title} count={rows.length} level={2} size="pane" />
      </div>
      <Panel variant="section">
        <QaTable label={title} rows={rows} words={words} layout={layout} />
      </Panel>
    </section>
  )
}
