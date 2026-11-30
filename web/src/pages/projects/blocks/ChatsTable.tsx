// The Overview's Chats table (f-008 R7, NCC-130 AC3; D01, T01, T01b, M01; blocks/AGENTS.md). Props only.
import {
  ContextMeter,
  type DataTableColumn,
  DataTable,
  DataTableToolbar,
  KindMark,
  PageHeader,
  Panel,
  StatusPill,
  TagIcon,
} from '@eshelton328/component-library-1701'
import { useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectOverview, ProjectPageWords } from '../types.ts'
import { useWideCards } from './useWideCards.ts'

const columnBase = { display: 'flex', flexDirection: 'column', gap: '16', minW: '[0]', gridColumn: '[1 / -1]' } as const
// D01 draws the heading 28 under the panel above, as Context drift's: the grid's 20 and 8 more.
const column = { desktop: css({ ...columnBase, mt: '8' }), tablet: css(columnBase), phone: css(columnBase) }
const note = css({ textStyle: 'small', color: 'fg.muted' })
// The chat's name as D01, T01 and T01b draw it (`bodySm`, 15 px at the Default text size).
const chatCell = css({ display: 'inline-flex', alignItems: 'center', gap: '8', minW: '[0]', textStyle: 'bodySm' })
const model = css({ textStyle: 'mono', color: 'fg.muted' })
// The heading row as Inbox and Queue have it (32 high, 44 on touch), the note at its end.
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md', '& > *': { flex: '1' } }),
  tablet: css({ display: 'flex', alignItems: 'center', minH: 'control.xl', '& > *': { flex: '1' } }),
  phone: css({ display: 'flex', alignItems: 'center', minH: 'control.xl', '& > *': { flex: '1' } }),
}
const mono = css({ textStyle: 'monoSm', color: 'fg.muted' })
// M01 draws a card's model line in `monoSm`, a step under DataTableCard's `mono`.
const line = css({ display: 'flex', alignItems: 'center', gap: '6', textStyle: 'monoSm' })
// The card's action slot lies over the card's open button, so a tap on the pill opens the chat here; a keyboard takes
// the open button. Each pill keeps its own width at the end.
const end = css({ display: 'flex', justifyContent: 'flex-end', cursor: 'pointer' })
// A card's tag line: the 12 px tag icon 4 before the tags, in `monoSm`, the icon in the middle of the first line.
const tagLine = css({ display: 'flex', alignItems: 'flex-start', gap: '4', textStyle: 'monoSm' })
const tagIcon = css({ display: 'flex', alignItems: 'center', h: '[1lh]' })
const pageSizes = [10, 25, 50] as const

type Rows = NonNullable<ProjectOverview['chats']>['rows']
type Row = Rows[number]

// The Workspaces sidebar's tones by status (liveWorkspaces.ts): an unknown chat has the idle tone.
const tones = { working: 'working', needsYou: 'needsYou', idle: 'idle', done: 'done', unknown: 'idle' } as const

/** Each area tag of `rows` with its number of chats, by name. */
function areas(rows: Rows) {
  const counts = new Map<string, number>()
  for (const tag of rows.flatMap((r) => r.tags ?? []).filter((t) => t.startsWith('area/')))
    counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([value, count]) => ({ value, label: value, count }))
}

// d-100: a context of 75 or more is drawn in amber, as the Workspaces page draws it.
const meter = (r: Row) => (r.context === undefined ? null : <ContextMeter value={r.context} high={r.context >= 75} />)

function columns(words: ProjectPageWords['chats']): DataTableColumn<Row>[] {
  return [
    {
      id: 'chat',
      header: words.columns.chat,
      share: { desktop: 40, tablet: 40 },
      cell: (r) => (
        <span className={chatCell}>
          {r.kind === undefined ? null : <KindMark kind={r.kind} title={words.agents[r.kind]} />}
          <span>{r.title}</span>
        </span>
      ),
    },
    {
      id: 'model',
      header: words.columns.model,
      share: { desktop: 11 },
      tablet: 'hide',
      cell: (r) => <span className={model}>{r.model}</span>,
    },
    { id: 'context', header: words.columns.context, share: { desktop: 14, tablet: 17 }, cell: meter },
    {
      id: 'tags',
      header: words.columns.tags,
      width: 'fill',
      cell: (r) => <span className={mono}>{r.tags?.join(' · ')}</span>,
    },
    {
      id: 'status',
      header: words.columns.status,
      align: 'end',
      cell: (r) => pill(words, r),
    },
  ]
}

const pill = (words: ProjectPageWords['chats'], r: Row) => (
  <StatusPill label={words.statuses[r.status]} tone={tones[r.status]} dot />
)

export type ChatsTableProps = {
  chats: NonNullable<ProjectOverview['chats']>
  words: ProjectPageWords['chats']
  layout: Viewport
  onChatOpen?: ((id: string) => void) | undefined
}

export function ChatsTable({ chats, words, layout, onChatOpen }: ChatsTableProps) {
  const [ref, wide] = useWideCards()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(pageSizes[0])
  const shape = layout === 'tablet' && wide ? 'desktop' : layout
  const text = query.trim().toLowerCase()
  const chips = areas(chats.rows)
  // A refresh can drop an area's last chat and so its chip: a pick with no chip filters nothing.
  const active = picked.filter((t) => chips.some((c) => c.value === t))
  const shown = chats.rows.filter(
    (c) =>
      (text === '' || `${c.title} ${c.workspace}`.toLowerCase().includes(text)) &&
      (active.length === 0 || active.some((t) => c.tags?.includes(t))),
  )
  const pages = Math.max(1, Math.ceil(shown.length / pageSize))
  const at = Math.min(page, pages)
  const read = chats.notRead === undefined
  const status = !read ? 'error' : chats.rows.length === 0 ? 'empty' : shown.length === 0 ? 'noMatch' : 'ready'
  const statusText = { error: chats.notRead, empty: words.none, noMatch: words.noMatch, ready: undefined }[status]
  return (
    <section ref={ref} className={column[layout]} aria-label={words.title}>
      <div className={head[layout]}>
        <PageHeader title={words.title} count={read ? chats.rows.length : undefined} level={2} size="pane">
          <span className={note}>{words.note}</span>
        </PageHeader>
      </div>
      {chats.rows.length === 0 ? null : (
        <DataTableToolbar
          layout={shape}
          search={{
            label: words.search,
            value: query,
            clearLabel: words.clear,
            onValueChange: (next) => {
              setQuery(next)
              setPage(1)
            },
          }}
          chips={
            chips.length === 0
              ? undefined
              : {
                  label: words.chips,
                  items: chips,
                  value: active,
                  onValueChange: (next) => {
                    setPicked(next)
                    setPage(1)
                  },
                }
          }
        />
      )}
      <Panel variant="section">
        <DataTable
          label={words.title}
          layout={shape}
          rows={shown.slice((at - 1) * pageSize, at * pageSize)}
          rowKey={(r) => r.id}
          columns={columns(words)}
          onRowSelect={
            onChatOpen === undefined
              ? undefined
              : (r) => {
                  onChatOpen(r.id)
                }
          }
          rowAction={
            shape === 'phone'
              ? (r) => (
                  <span
                    className={end}
                    onClick={() => {
                      onChatOpen?.(r.id)
                    }}
                  >
                    {pill(words, r)}
                  </span>
                )
              : undefined
          }
          actionLabel={words.columns.status}
          card={(r) => ({
            title: r.title,
            detail: (
              <span className={line}>
                {r.model}
                {meter(r)}
              </span>
            ),
            meta: (
              <span className={tagLine}>
                <span className={tagIcon}>
                  <TagIcon size="12" />
                </span>
                <span>{r.tags?.join(' ·\u{a0}')}</span>
              </span>
            ),
          })}
          status={status}
          statusText={statusText}
          pager={{
            page: at,
            pageSize,
            total: shown.length,
            onPageChange: setPage,
            pageSizes,
            onPageSizeChange: (next) => {
              setPageSize(next)
              setPage(1)
            },
          }}
        />
      </Panel>
    </section>
  )
}
