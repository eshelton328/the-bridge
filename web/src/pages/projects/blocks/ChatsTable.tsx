// The Overview's Chats table on the desktop and a tablet (f-008 R7, NCC-130 AC3; D01, T01, T01b; blocks/AGENTS.md).
// The phone keeps `ChatsPanel`'s list. Props only.
import {
  ContextMeter,
  type DataTableColumn,
  DataTable,
  DataTableToolbar,
  KindMark,
  PageHeader,
  Panel,
  StatusPill,
} from '@eshelton328/component-library-1701'
import { useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { ProjectOverview, ProjectPageWords } from '../types.ts'
import { areas, type ChatsPanelProps, tones } from './ChatsPanel.tsx'
import { useWideCards } from './useWideCards.ts'

const columnBase = { display: 'flex', flexDirection: 'column', gap: '16', minW: '[0]', gridColumn: '[1 / -1]' } as const
// D01 draws the heading 28 under the panel above, as Context drift's: the grid's 20 and 8 more.
const column = { desktop: css({ ...columnBase, mt: '8' }), tablet: css(columnBase) }
const note = css({ textStyle: 'small', color: 'fg.muted' })
// The chat's name as D01, T01 and T01b draw it (`bodySm`, 15 px at the Default text size).
const chatCell = css({ display: 'inline-flex', alignItems: 'center', gap: '8', minW: '[0]', textStyle: 'bodySm' })
const model = css({ textStyle: 'mono', color: 'fg.muted' })
// The heading row as Inbox and Queue have it (32 high, 44 on touch), the note at its end.
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md', '& > *': { flex: '1' } }),
  tablet: css({ display: 'flex', alignItems: 'center', minH: 'control.xl', '& > *': { flex: '1' } }),
}
const mono = css({ textStyle: 'monoSm', color: 'fg.muted' })
const pageSizes = [10, 25, 50] as const

type Row = NonNullable<ProjectOverview['chats']>['rows'][number]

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
      cell: (r) => <StatusPill label={words.statuses[r.status]} tone={tones[r.status]} dot />,
    },
  ]
}

export function ChatsTable({ chats, words, layout, onChatOpen }: ChatsPanelProps & { layout: 'desktop' | 'tablet' }) {
  const [ref, wide] = useWideCards()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(pageSizes[0])
  const shape = wide ? 'desktop' : layout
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
