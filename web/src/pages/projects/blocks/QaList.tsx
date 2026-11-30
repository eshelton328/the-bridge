// The QA tab (f-008 increment three; D06, T06b, T06, M06): Search QA and a chip for each repository with its
// count, which filter both groups (R5), then Before merge and After merge, each a QaSection with its table (cards
// on the phone) and pager. A group with no item is not drawn. Props only.
import type { QaItem, QaPhase } from '@bridge/contract'
import { DataTableToolbar } from '@eshelton328/component-library-1701'
import { useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectQa } from '../types.ts'
import { QaSection } from './QaSection.tsx'
import type { QaWords } from './qaRow.ts'

// D06 and T06 put each part 28 under the one above, which no spacing token has (LIBRARY_GAPS.md, Spacing 28);
// M06 puts them 20 apart (Figma 259:75, 259:94, 259:243). D06 and T06 draw the search row 28 under the tabs
// (256:94, 258:43), 16 more than the tab panel's own 12 gives; M06 draws it 20 under them (259:44), 8 more.
const page = {
  wide: css({ display: 'flex', flexDirection: 'column', gap: '24', pt: '16' }),
  phone: css({ display: 'flex', flexDirection: 'column', gap: '20', pt: '8' }),
}
const line = css({ textStyle: 'small', color: 'fg.muted', px: '10', pt: '12' })
const phases: readonly QaPhase[] = ['beforeMerge', 'afterMerge']

/** Each repository of `rows` with its number of items, by name. */
function repositories(rows: QaItem[]) {
  const counts = new Map<string, number>()
  for (const r of rows) if (r.repository !== null) counts.set(r.repository, (counts.get(r.repository) ?? 0) + 1)
  return [...counts].map(([value, count]) => ({ value, label: value, count }))
}

export type QaListProps = {
  qa: ProjectQa
  words: QaWords
  layout: Viewport
  /** A press on a table row opens its QA item. */
  onOpen?: ((issue: string) => void) | undefined
  busyIssues?: ReadonlySet<string> | undefined
  stopAllBusy?: boolean | undefined
  notice?: string | undefined
  onLaunch?: ((issue: string) => void) | undefined
  onStop?: ((issue: string) => void) | undefined
  onStopAll?: (() => void) | undefined
}

export function QaList({
  qa,
  words,
  layout,
  onOpen,
  busyIssues,
  stopAllBusy,
  notice,
  onLaunch,
  onStop,
  onStopAll,
}: QaListProps) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  if (qa.notRead !== undefined)
    return (
      <p role="status" className={line}>
        {qa.notRead}
      </p>
    )
  if (qa.rows.length === 0) return <p className={line}>{words.noQa}</p>
  const chips = repositories(qa.rows)
  const active = picked.filter((r) => chips.some((c) => c.value === r))
  const text = query.trim().toLowerCase()
  const shown = qa.rows.filter(
    (r) =>
      (text === '' ||
        `${r.title} ${r.issue} ${r.pr === null ? '' : `#${String(r.pr)}`} ${r.repository ?? ''}`
          .toLowerCase()
          .includes(text)) &&
      (active.length === 0 || (r.repository !== null && active.includes(r.repository))),
  )
  const t = words.qaTools
  return (
    <div className={layout === 'phone' ? page.phone : page.wide}>
      <DataTableToolbar
        layout={layout}
        search={{ label: t.search, value: query, onValueChange: setQuery }}
        chips={
          chips.length === 0 ? undefined : { label: t.chips, items: chips, value: active, onValueChange: setPicked }
        }
      />
      {notice === undefined ? null : (
        <p role="status" className={line}>
          {notice}
        </p>
      )}
      <p role="status" className={line} hidden={shown.length > 0}>
        {t.noMatch}
      </p>
      {phases.map((phase) => {
        const rows = shown.filter((r) => r.phase === phase)
        return rows.length === 0 ? null : (
          <QaSection
            key={phase}
            phase={phase}
            rows={rows}
            words={words}
            layout={layout}
            readAt={qa.readAt}
            filter={`${text}\n${active.join('\n')}`}
            onOpen={onOpen}
            busyIssues={busyIssues}
            stopAllBusy={stopAllBusy}
            onLaunch={onLaunch}
            onStop={onStop}
            onStopAll={onStopAll}
          />
        )
      })}
    </div>
  )
}
