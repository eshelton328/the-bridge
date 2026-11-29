// The Ideas tab (R10): the heading with the count and the toolbar of the frames (D08 262:2, T08 264:2, M08 265:2):
// the search, a chip for each tag with its count and the sort. Under it a compact `ListRow` for each idea, with its
// kind, state and tags in the meta and the day of its change at the end; a row opens its idea's page (R11). The
// pager shows 10 of them at a time (NCC-132 AC1); a search, a chip or a sort goes back to page 1. The page keeps
// the view (`view`), so Back to Ideas returns to it; a status line says when no idea matches. The frames' table is
// the next PR's. Props only.
import {
  Button,
  DataTableToolbar,
  ListRow,
  PageHeader,
  Pager,
  PlusIcon,
  SelectField,
  Tooltip,
} from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import { IdeaSort, type IdeasView, type ProjectIdeas } from '../types.ts'
import { ideaMeta, ideaText, type IdeaWords, sorted, tagChips } from './ideaRows.ts'

export { ideaMeta } from './ideaRows.ts'

const column = css({ display: 'flex', flexDirection: 'column', gap: '16', minW: '[0]' })
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md' }),
  touch: css({ display: 'flex', alignItems: 'center', minH: 'control.xl' }),
}
const list = css({ display: 'flex', flexDirection: 'column' })
const line = css({ textStyle: 'small', color: 'fg.muted', px: '10', pt: '12' })
const pageSizes = [10, 25, 50] as const
/** The view with no search or chip, the server's order (newest change first), page 1 and 10 rows. */
const firstView: IdeasView = { query: '', tags: [], sort: 'updated', dir: 'desc', page: 1, pageSize: pageSizes[0] }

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
  const sorts = Object.entries(tools.sorts).map(([value, label]) => ({ value, label }))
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
        <div>
          <DataTableToolbar
            layout={layout}
            search={{ label: tools.search, value: query, onValueChange: (next) => change({ query: next, page: 1 }) }}
            chips={{
              label: tools.chips,
              items: chips,
              value: active,
              onValueChange: (next) => change({ tags: next, page: 1 }),
            }}
            end={
              <SelectField
                label={tools.sort}
                options={sorts}
                value={sort}
                onValueChange={(next) => {
                  const picked = IdeaSort.safeParse(next)
                  // Updated is newest first, the others from A or the first kind or state.
                  if (picked.success)
                    change({ sort: picked.data, dir: picked.data === 'updated' ? 'desc' : 'asc', page: 1 })
                }}
              />
            }
          />
          {/* Always in the page, so a screen reader hears the line when a search empties the list. */}
          <p role="status" className={shown.length === 0 ? line : undefined}>
            {shown.length === 0 ? tools.noMatch : ''}
          </p>
          <ul className={list} aria-label={words.ideas}>
            {shown.slice((at - 1) * pageSize, at * pageSize).map((idea) => (
              <li key={idea.id}>
                <ListRow
                  density="compact"
                  padding={layout === 'phone' ? 'phoneSides' : undefined}
                  title={idea.title}
                  meta={ideaMeta(idea, words)}
                  trailing={idea.updated}
                  onSelect={() => onOpen?.(idea.id)}
                />
              </li>
            ))}
          </ul>
          {shown.length === 0 ? null : (
            <Pager
              page={at}
              pageSize={pageSize}
              total={shown.length}
              onPageChange={(next) => change({ page: next })}
              pageSizes={pageSizes}
              onPageSizeChange={(next) => change({ pageSize: next, page: 1 })}
              size={layout}
            />
          )}
        </div>
      )}
    </section>
  )
}
