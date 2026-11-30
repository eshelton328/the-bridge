// The Overview's Inbox and Queue panels (R5, R6; D01, T01, T01b, M01): each a
// heading with its count over a Panel of groups. Inbox: the project's items,
// "Needs you" open and "To review" closed. Queue: its open PRs as "In
// progress", each with its pill, and the line of repositories not read. Side
// by side and as tall as each other on the desktop and on a tablet as wide as
// `shell.detailWide` (T01b, `useWideCards`); one over the other on a tablet in
// portrait or a phone. Props only.
import {
  Badge,
  GroupHeader,
  KindTile,
  ListRow,
  PageHeader,
  Panel,
  Stack,
  StatusPill,
} from '@eshelton328/component-library-1701'
import { type ReactNode, useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectOverview, ProjectPageWords, ProjectsUi } from '../types.ts'
import { ContextDrift } from './ContextDrift.tsx'
import { ChatsTable } from './ChatsTable.tsx'
import { pullTones } from './pullTones.ts'
import { useWideCards } from './useWideCards.ts'

// The frames' heading row is 32 high (44 on touch) with the title in its middle, 16 over the panel.
// On the phone the tab list's 2 px padding, the tabs' 12 gap and a 6 top start the heading row 20 under
// the tabs, as M01 draws it.
const grid = {
  desktop: css({ display: 'grid', gridTemplateColumns: '[repeat(2, minmax(0, 1fr))]', gap: '20', pt: '12' }),
  tablet: css({ display: 'grid', gap: '24', pt: '12' }),
  phone: css({ display: 'grid', gap: '24', pt: '6' }),
} as const satisfies Record<Viewport, string>
// A wide tablet (T01b): the desktop's two columns, with the tablet's 24 between the rows.
const wideGrid = css({
  display: 'grid',
  gridTemplateColumns: '[repeat(2, minmax(0, 1fr))]',
  columnGap: '20',
  rowGap: '24',
  pt: '12',
})
const head = {
  desktop: css({ display: 'flex', alignItems: 'center', minH: 'control.md' }),
  touch: css({ display: 'flex', alignItems: 'center', minH: 'control.xl' }),
}
// The panel fills the column, so the shorter panel grows to the other's height.
const column = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '16',
  minW: '[0]',
  '& > :last-child': { flex: '1' },
})
const unreadLine = css({ textStyle: 'small', color: 'fg.muted', px: '10' })
const nestedIssues = css({
  pl: '16',
  borderLeftWidth: 'default',
  borderLeftStyle: 'solid',
  borderLeftColor: 'border.default',
  ml: '10',
})

const priorityBadge = (priority: number): { label: string; tone: 'danger' | 'needsYou' | 'running' | 'idle' } => {
  switch (priority) {
    case 1:
      return { label: 'Urgent', tone: 'danger' }
    case 2:
      return { label: 'High', tone: 'needsYou' }
    case 3:
      return { label: 'Medium', tone: 'running' }
    case 4:
      return { label: 'Low', tone: 'idle' }
    default:
      return { label: 'No priority', tone: 'idle' }
  }
}

type Group = 'needsYou' | 'toReview' | 'inProgress' | 'upNext'

export type OverviewPanelsProps = {
  overview: ProjectOverview
  words: ProjectPageWords
  layout: Viewport
  groupsOpen: NonNullable<ProjectsUi['groupsOpen']>
  onGroupOpen?: ((group: Group, open: boolean) => void) | undefined
  /** Context drift's Run check was pressed (R9). */
  onRunDrift?: (() => void) | undefined
  onChatOpen?: ((id: string) => void) | undefined
  /** An Inbox row with an ID was pressed: open that item on the Inbox page. */
  onInboxOpen?: ((id: string) => void) | undefined
  /** Opens a link in a new tab: an In progress PR row. */
  onLinkOpen?: ((url: string) => void) | undefined
}

export function OverviewPanels(props: OverviewPanelsProps) {
  const { overview, words, layout, groupsOpen, onGroupOpen, onRunDrift, onChatOpen, onInboxOpen, onLinkOpen } = props
  const { inbox, queue } = overview
  const [ref, wide] = useWideCards()
  const [expandedProjects, setExpandedProjects] = useState<ReadonlySet<string>>(() => new Set())
  const padding = layout === 'phone' ? 'phoneSides' : undefined
  const open = (group: Group) => groupsOpen[group] ?? group !== 'toReview'
  const labelOf = (name: Group) => (name === 'upNext' ? 'Up next' : words.panels[name])
  const toggleProject = (id: string) => {
    setExpandedProjects((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const group = (name: Group, count: number, rows: ReactNode) => (
    <>
      <GroupHeader
        label={labelOf(name)}
        count={count}
        open={open(name)}
        onOpenChange={(next) => onGroupOpen?.(name, next)}
      />
      {open(name) ? <Stack gap="0">{rows}</Stack> : null}
    </>
  )
  // A live row opens its item on the Inbox page; the frames draw no chevron, so only the press state shows it.
  const opener = (id: string | undefined) =>
    id === undefined || onInboxOpen === undefined
      ? undefined
      : () => {
          onInboxOpen(id)
        }
  const rows = (items: ProjectOverview['inbox']['needsYou']) =>
    items.map((i) => (
      <ListRow
        key={`${i.title} ${i.age}`}
        density="compact"
        padding={padding}
        title={i.title}
        meta={i.meta}
        leading={<KindTile kind={i.kind} title={words.kinds[i.kind]} />}
        trailing={i.age}
        onSelect={opener(i.id)}
      />
    ))
  const section = (title: string, count: number, body: ReactNode) => (
    <section className={column} aria-label={title}>
      <div className={layout === 'desktop' ? head.desktop : head.touch}>
        <PageHeader title={title} count={count} level={2} size="pane" />
      </div>
      <Panel>
        <Stack gap="4">{body}</Stack>
      </Panel>
    </section>
  )
  return (
    <div ref={ref} className={layout === 'tablet' && wide ? wideGrid : grid[layout]} data-figma="overview panels">
      {section(
        words.panels.inbox,
        inbox.needsYou.length + inbox.toReview.length,
        <>
          {group('needsYou', inbox.needsYou.length, rows(inbox.needsYou))}
          {group('toReview', inbox.toReview.length, rows(inbox.toReview))}
          {inbox.notRead === undefined ? null : (
            <p role="status" className={unreadLine}>
              {inbox.notRead}
            </p>
          )}
        </>,
      )}
      {section(
        words.panels.queue,
        queue.inProgress.length + (queue.upNext?.length ?? 0),
        <>
          {group(
            'inProgress',
            queue.inProgress.length,
            queue.inProgress.map((p) => {
              const badge =
                p.local === true
                  ? { label: 'Local', tone: 'idle' as const }
                  : p.priority !== undefined && p.priority > 0
                    ? priorityBadge(p.priority)
                    : undefined
              return (
                <ListRow
                  key={p.meta}
                  density="compact"
                  padding={padding}
                  title={p.title}
                  meta={p.meta}
                  leading={
                    badge === undefined ? undefined : (
                      <Badge label={badge.label} variant="pill" tone={badge.tone} size="sm" />
                    )
                  }
                  trailing={<StatusPill label={words.pulls[p.status]} tone={pullTones[p.status]} dot />}
                  onSelect={
                    p.url !== undefined && onLinkOpen !== undefined ? () => onLinkOpen(p.url as string) : undefined
                  }
                />
              )
            }),
          )}
          {queue.upNext !== undefined || queue.linear !== undefined
            ? group(
                'upNext',
                queue.upNext?.length ?? 0,
                <>
                  {queue.linear === 'noTeam' ? (
                    <p className={unreadLine}>No Linear team in project.yaml</p>
                  ) : queue.linear === 'notRead' ? (
                    <p role="status" className={unreadLine}>
                      Linear queue not read
                    </p>
                  ) : null}
                  {(queue.upNext ?? []).map((proj) => {
                    const expanded = expandedProjects.has(proj.id)
                    const badge = priorityBadge(proj.priority)
                    const openCount = proj.openIssues === 1 ? '1 open issue' : `${String(proj.openIssues)} open issues`
                    return (
                      <div key={proj.id}>
                        <ListRow
                          density="compact"
                          padding={padding}
                          title={proj.name}
                          meta={`${proj.status} · ${openCount}`}
                          leading={<Badge label={badge.label} variant="pill" tone={badge.tone} size="sm" />}
                          selected={expanded}
                          onSelect={() => toggleProject(proj.id)}
                        />
                        {expanded ? (
                          <div className={nestedIssues}>
                            <Stack gap="0">
                              {proj.issues.length === 0 ? (
                                <p className={unreadLine}>No Backlog or Todo issues</p>
                              ) : (
                                proj.issues.map((item) => {
                                  const issueBadge = priorityBadge(item.priority)
                                  return (
                                    <ListRow
                                      key={item.id}
                                      density="compact"
                                      padding={padding}
                                      title={item.title}
                                      meta={`${item.issue} · ${item.state}`}
                                      trailing={
                                        item.priority > 0 ? (
                                          <Badge
                                            label={issueBadge.label}
                                            variant="pill"
                                            tone={issueBadge.tone}
                                            size="sm"
                                          />
                                        ) : undefined
                                      }
                                    />
                                  )
                                })
                              )}
                            </Stack>
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </>,
              )
            : null}
          {queue.unread === undefined ? null : <p className={unreadLine}>{queue.unread}</p>}
          {queue.notRead === undefined ? null : (
            <p role="status" className={unreadLine}>
              {queue.notRead}
            </p>
          )}
        </>,
      )}
      {overview.drift === undefined ? null : <ContextDrift drift={overview.drift} layout={layout} onRun={onRunDrift} />}
      {overview.chats === undefined ? null : (
        <ChatsTable chats={overview.chats} words={words.chats} layout={layout} onChatOpen={onChatOpen} />
      )}
    </div>
  )
}
