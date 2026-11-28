// The QA tab (f-008 increment three; D06, T06b, T06, M06): Search QA and a chip for each repository with its
// count, which filter both groups (R5), then Before merge and After merge, each a QaSection with its table (cards
// on the phone) and pager. A group with no item is not drawn. Props only.
import type { QaItem, QaPhase } from '@bridge/contract'
import { FilterChips, SearchField, SearchIcon } from '@eshelton328/component-library-1701'
import { useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectQa } from '../types.ts'
import { QaSection } from './QaSection.tsx'
import type { QaWords } from './qaRow.ts'

// The frames put each part 28 under the one above, which no spacing token has (LIBRARY_GAPS.md, Spacing 28).
const page = css({ display: 'flex', flexDirection: 'column', gap: '24' })
const tools = {
  wide: css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12', minW: '[0]' }),
  touch: css({ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '10', minW: '[0]' }),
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
}

export function QaList({ qa, words, layout }: QaListProps) {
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
      (text === '' || `${r.title} ${r.issue} ${r.repository ?? ''}`.toLowerCase().includes(text)) &&
      (active.length === 0 || (r.repository !== null && active.includes(r.repository))),
  )
  const t = words.qaTools
  return (
    <div className={page}>
      <div className={layout === 'desktop' ? tools.wide : tools.touch}>
        <SearchField
          label={t.search}
          placeholder={t.search}
          icon={<SearchIcon />}
          value={query}
          onValueChange={setQuery}
        />
        {chips.length === 0 ? null : (
          <FilterChips
            label={t.chips}
            items={chips}
            value={active}
            size={layout === 'phone' ? 'phone' : 'compact'}
            onValueChange={setPicked}
          />
        )}
      </div>
      <p role="status" className={line} hidden={shown.length > 0}>
        {t.noMatch}
      </p>
      {phases.map((phase) => {
        const rows = shown.filter((r) => r.phase === phase)
        return rows.length === 0 ? null : (
          <QaSection key={phase} phase={phase} rows={rows} words={words} layout={layout} readAt={qa.readAt} />
        )
      })}
    </div>
  )
}
