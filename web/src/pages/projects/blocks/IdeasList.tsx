// The Ideas tab (R10) as the frames draw it (D08 262:2, T08 264:2, T08b 263:2, M08 265:2): the heading with the
// count, the toolbar (search and a chip for each tag with its count), then the library `DataTable` in a section
// panel: Idea (the title over the summary), Tags, Kind, State and Updated, with the sort on the heads, phone cards
// and the pager (NCC-132 AC1). A row opens its idea's page (R11). A search, a chip or a sort goes back to page 1.
// The page keeps the view (`view`), so Back to Ideas returns to it. New idea shows off until increment four.
// Props only.
import {
  Button,
  DataTable,
  type DataTableColumn,
  DataTableTitle,
  DataTableToolbar,
  MetaLine,
  PageHeader,
  Panel,
  PlusIcon,
  StatusPill,
  TagIcon,
  Tooltip,
  TruncatedText,
} from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { type IdeaRow, IdeaSort, type IdeasView, type ProjectIdeas } from '../types.ts'
import { ideaText, type IdeaWords, pills, shares, sorted, tagChips } from './ideaRows.ts'

export { ideaMeta } from './ideaRows.ts'

const column = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '16',
  minW: '[0]',
})
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md' }),
  touch: css({ display: 'flex', alignItems: 'center', minH: 'control.xl' }),
}
const line = css({ textStyle: 'small', color: 'fg.muted', px: '10', pt: '12' })
const tagLine = css({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6',
  textStyle: 'monoSm',
  color: 'fg.muted',
})
// No width of its own, so the one-line summary never widens the Idea column past its share.
const cut = css({ display: 'block', w: '[0]', minW: '[100%]' })
const muted = css({ textStyle: 'small', color: 'fg.muted' })
const pageSizes = [10, 25, 50] as const
/** The view with no search or chip, the server's order (newest change first), page 1 and 10 rows. */
const firstView: IdeasView = {
  query: '',
  tags: [],
  sort: 'updated',
  dir: 'desc',
  page: 1,
  pageSize: pageSizes[0],
}

/** An idea's state as its pill. */
const statePill = (idea: IdeaRow, words: Pick<IdeaWords, 'ideaStates'>) => (
  <StatusPill label={words.ideaStates[idea.state]} {...pills[idea.state]} />
)

/** The table's columns: Idea (the title over the summary), Tags, Kind, State and Updated; Tags and Kind not on a tablet. */
const ideaColumns = (words: IdeaWords): DataTableColumn<IdeaRow>[] => [
  {
    id: 'title',
    header: words.ideaTools.sorts.title,
    // The summary keeps to one line with an ellipsis, as D08 and T08 cut it; the tooltip shows it whole.
    cell: (i) => (
      <DataTableTitle
        title={i.title}
        detail={
          i.summary === '' ? undefined : (
            <span className={cut}>
              <TruncatedText>{i.summary}</TruncatedText>
            </span>
          )
        }
      />
    ),
    sortable: true,
    share: shares.title,
  },
  {
    id: 'tags',
    header: words.ideaTools.tags,
    cell: (i) =>
      i.tags.length === 0 ? null : (
        <span className={tagLine}>
          <TagIcon />
          {i.tags.join(' · ')}
        </span>
      ),
    tablet: 'hide',
    share: shares.tags,
  },
  {
    id: 'kind',
    header: words.ideaTools.sorts.kind,
    cell: (i) => <span className={muted}>{words.ideaKinds[i.kind]}</span>,
    sortable: true,
    tablet: 'hide',
    share: shares.kind,
  },
  {
    id: 'state',
    header: words.ideaTools.sorts.state,
    cell: (i) => statePill(i, words),
    sortable: true,
    share: shares.state,
  },
  {
    id: 'updated',
    header: words.ideaTools.sorts.updated,
    cell: (i) => <span className={muted}>{i.updated}</span>,
    align: 'end',
    sortable: true,
    sortFirst: 'desc',
    share: shares.updated,
  },
]

export type IdeasListProps = {
  ideas: ProjectIdeas
  words: IdeaWords
  layout: Viewport
  /** The search, chips, sort and page; the first view when not set. */
  view?: IdeasView | undefined
  onViewChange?: ((view: IdeasView) => void) | undefined
  onOpen?: ((id: string) => void) | undefined
}

export function IdeasList({ ideas, words, layout, view = firstView, onViewChange, onOpen }: IdeasListProps) {
  const { query, tags, sort, dir, page, pageSize } = view
  const change = (next: Partial<IdeasView>) => onViewChange?.({ ...view, ...next })
  const tools = words.ideaTools
  const chips = tagChips(ideas.rows)
  // A refresh can drop a tag's last idea and so its chip: a pick with no chip filters nothing.
  const active = tags.filter((t) => chips.some((c) => c.value === t))
  const text = query.trim().toLowerCase()
  const shown = sorted(
    ideas.rows.filter(
      (i) =>
        (text === '' || ideaText(i, words).includes(text)) &&
        (active.length === 0 || active.some((t) => i.tags.includes(t))),
    ),
    sort,
    dir,
  )
  const at = Math.min(page, Math.max(1, Math.ceil(shown.length / pageSize)))
  const pill = (idea: IdeaRow) => statePill(idea, words)
  const columns = ideaColumns(words)
  const read = ideas.notRead === undefined
  return (
    <section className={column} aria-label={words.ideas}>
      <div className={layout === 'desktop' ? head.desktop : head.touch}>
        <PageHeader title={words.ideas} count={read ? ideas.rows.length : undefined} level={2} size="pane">
          {/* The frames draw New idea; it is off until increment four, and the focusable wrapper gives the reason. */}
          <Tooltip content={tools.newIdeaLater}>
            <span tabIndex={0} aria-label={`${tools.newIdea}: ${tools.newIdeaLater}`}>
              <Button variant="secondary" size={layout === 'desktop' ? 'md' : 'lg'} disabled>
                <PlusIcon />
                {tools.newIdea}
              </Button>
            </span>
          </Tooltip>
        </PageHeader>
      </div>
      {!read ? (
        <p role="status" className={line}>
          {ideas.notRead}
        </p>
      ) : ideas.rows.length === 0 ? (
        <p className={line}>{words.noIdeas}</p>
      ) : (
        <>
          <DataTableToolbar
            layout={layout}
            search={{
              label: tools.search,
              value: query,
              onValueChange: (next) => change({ query: next, page: 1 }),
            }}
            chips={{
              label: tools.chips,
              items: chips,
              value: active,
              onValueChange: (next) => change({ tags: next, page: 1 }),
            }}
          />
          <Panel variant="section">
            <DataTable
              label={words.ideas}
              layout={layout}
              rows={shown.slice((at - 1) * pageSize, at * pageSize)}
              rowKey={(i) => i.id}
              columns={columns}
              sort={{ column: sort, dir }}
              onSortChange={(next) => {
                const picked = IdeaSort.safeParse(next.column)
                if (picked.success) change({ sort: picked.data, dir: next.dir, page: 1 })
              }}
              onRowSelect={(i) => onOpen?.(i.id)}
              card={(i) => ({
                title: i.title,
                detail: i.summary === '' ? undefined : i.summary,
                meta: <MetaLine leading={pill(i)} items={[words.ideaKinds[i.kind], i.updated]} />,
              })}
              status={shown.length === 0 ? 'noMatch' : 'ready'}
              statusText={tools.noMatch}
              pager={{
                page: at,
                pageSize,
                total: shown.length,
                onPageChange: (next) => change({ page: next }),
                pageSizes,
                onPageSizeChange: (next) => change({ pageSize: next, page: 1 }),
              }}
            />
          </Panel>
        </>
      )}
    </section>
  )
}
