import type { QaItem } from '@bridge/contract'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { QaList } from './QaList.tsx'

const words = {
  qaGroups: { beforeMerge: 'Before merge', afterMerge: 'After merge' },
  noQa: 'Nothing waits for your check',
  qaStatuses: {
    waiting: 'Waiting for you',
    changesRequested: 'Changes requested',
    ciFailing: 'CI failing',
    approved: 'Approved',
  },
  qaWorktrees: {
    stopped: 'Stopped',
    starting: 'Starting',
    running: 'Running',
    failed: 'Failed',
    servedApp: 'Served app',
  },
  qaTools: {
    search: 'Search QA',
    chips: 'Repositories',
    noMatch: 'No QA item matches',
    heads: {
      work: 'Work',
      repository: 'Repository',
      status: 'Status',
      worktree: 'Worktree',
      comments: 'Comments',
      asked: 'Asked',
      action: 'Actions',
    },
    launch: 'Launch',
    stop: 'Stop',
    open: 'Open',
    stopAll: 'Stop all',
    offLine: 'Launch, Stop and Stop all are off until NCC-202: the server cannot start or stop a build yet.',
    ago: { minutes: 'min ago', hours: 'h ago', days: 'd ago' },
  },
}
const item = { comments: 0, launch: { url: null, blocked: null } } as const
const row = (issue: string, title: string, rest: Partial<QaItem>): QaItem => ({
  ...item,
  issue,
  title,
  phase: 'beforeMerge',
  repository: 'example-app',
  pr: 12,
  status: 'waiting',
  worktree: 'stopped',
  askedAt: '2026-11-27T10:00:00.000Z',
  issueUrl: `https://linear.app/example/issue/${issue}`,
  ...rest,
})
const rows: QaItem[] = [
  row('NCC-7', 'Sample work that waits for a check', {}),
  row('NCC-8', 'Another sample in a second repository', {
    repository: 'example-lib',
    pr: 4,
    status: 'ciFailing',
    askedAt: '2026-11-27T11:30:00.000Z',
    launch: { url: null, blocked: 'ciFailing' },
  }),
  row('NCC-3', 'Sample work on the served app', {
    phase: 'afterMerge',
    pr: null,
    status: 'changesRequested',
    worktree: 'servedApp',
    comments: 2,
  }),
]

const meta = {
  title: 'Pages/Projects/Blocks/QaList',
  component: QaList,
  args: { words, layout: 'desktop', qa: { rows, readAt: '2026-11-27T12:00:00.000Z' } },
} satisfies Meta<typeof QaList>

export default meta
type Story = StoryObj<typeof meta>

/** Two tables, Asked newest first; Launch is off for an item whose CI fails. */
export const Groups: Story = {
  play: async ({ canvas }) => {
    const before = within(canvas.getByRole('region', { name: 'Before merge' }))
    const titles = before.getAllByRole('row').slice(1)
    await expect(titles).toHaveLength(2)
    await expect(titles[0]).toHaveTextContent('Another sample in a second repository')
    await expect(titles[0]).toHaveTextContent('30 min ago')
    await expect(before.getByRole('columnheader', { name: 'Repository' })).toBeVisible()
    await expect(before.getAllByRole('button', { name: 'Launch' })[0]).toBeDisabled()
    await expect(within(canvas.getByRole('region', { name: 'After merge' })).getByText('NCC-3')).toBeVisible()
  },
}

/** A head sorts its column: Work puts the titles A to Z. */
export const Sort: Story = {
  play: async ({ canvas }) => {
    const before = within(canvas.getByRole('region', { name: 'Before merge' }))
    await userEvent.click(before.getByRole('button', { name: 'Work' }))
    await expect(before.getByRole('columnheader', { name: 'Work' })).toHaveAttribute('aria-sort', 'ascending')
    await expect(before.getAllByRole('row')[1]).toHaveTextContent('Another sample')
    await userEvent.click(before.getByRole('button', { name: 'Status' }))
    await expect(before.getAllByRole('row')[1]).toHaveTextContent('Sample work that waits')
  },
}

/** The search and a repository chip filter both tables; no match says so. */
export const Filter: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^example-lib/ }))
    await expect(canvas.queryByRole('region', { name: 'After merge' })).toBeNull()
    await expect(canvas.getAllByRole('row')).toHaveLength(2)
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search QA' }), 'nothing like this')
    await expect(canvas.getByRole('status')).toHaveTextContent('No QA item matches')
  },
}

/** A search finds an item by the PR number that its row shows. */
export const SearchPr: Story = {
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search QA' }), '#4')
    const before = within(canvas.getByRole('region', { name: 'Before merge' }))
    await expect(before.getAllByRole('row')).toHaveLength(2)
    await expect(before.getAllByRole('row')[1]).toHaveTextContent('Another sample in a second repository')
  },
}

const many = Array.from({ length: 25 }, (_, i) =>
  row(`NCC-${String(100 + i)}`, `Item ${String(i + 1)}`, { askedAt: new Date(Date.UTC(2026, 10, 1, i)).toISOString() }),
)

/** A new search goes back to page 1, so no match hides on an earlier page. */
export const FilterPage: Story = {
  args: { qa: { rows: many, readAt: '2026-11-27T12:00:00.000Z' } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Next page' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Next page' }))
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search QA' }), 'item 1')
    await expect(canvas.getAllByRole('row')).toHaveLength(11)
  },
}

const longTitle =
  'A sample work title that is much too long for the Work column of a table on a tablet, so it needs two lines'

/** A long title and its line wrap in the Work column, so all of their text shows. */
export const LongTitle: Story = {
  args: { layout: 'tablet', qa: { rows: [row('NCC-9', longTitle, {})], readAt: '2026-11-27T12:00:00.000Z' } },
  play: async ({ canvas }) => {
    for (const el of [canvas.getByText(longTitle), canvas.getByText('example-app · #12')]) {
      await expect(el).toBeVisible()
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth)
    }
  },
}

/** The phone draws a card for each item, with the repository and the work's ID in one line. */
export const Phone: Story = {
  args: { layout: 'phone' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.queryByRole('table')).toBeNull()
    // Each card's repository and work ID line, whose parts are cut on their own (M06).
    await expect(canvas.getByText('Sample work that waits for a check')).toBeVisible()
    const details = [...canvasElement.querySelectorAll('[data-figma="qa · card detail"]')]
    for (const d of details) await expect(d).toBeVisible()
    const lines = details.map((e) => e.textContent)
    await expect(lines).toContain('example-app · #12')
    await expect(lines).toContain('example-app · NCC-3')
    // A screen reader hears what the card's number counts, as its icon is hidden.
    await expect(canvas.getByText('Comments').parentElement).toHaveTextContent('2 Comments')
  },
}

/**
 * A press on a row opens its item; a press on its Open does not. Open opens the served app in a new tab (R10);
 * Launch, Stop and Stop all are off until the server has their routes (NCC-202).
 */
export const Open: Story = {
  args: { onOpen: fn() },
  play: async ({ canvas, args }) => {
    const before = within(canvas.getByRole('region', { name: 'Before merge' }))
    await expect(before.getByRole('button', { name: 'Stop all' })).toBeDisabled()
    for (const b of before.getAllByRole('button', { name: /^(Launch|Stop)$/ })) await expect(b).toBeDisabled()
    const after = within(canvas.getByRole('region', { name: 'After merge' }))
    const open = after.getAllByRole('link', { name: 'Open' })[0]
    if (open === undefined) throw new Error('no Open link')
    await expect(open).toHaveAttribute('href', '/')
    await expect(open).toHaveAttribute('target', '_blank')
    // The test keeps the new tab shut; the press still reaches the row, which must not open the item.
    open.addEventListener(
      'click',
      (e) => {
        e.preventDefault()
      },
      { once: true },
    )
    await userEvent.click(open)
    await expect(args.onOpen).not.toHaveBeenCalled()
    const first = before.getAllByRole('row')[2]
    if (first === undefined) throw new Error('no second row')
    await userEvent.click(within(first).getByRole('button', { name: /Sample work that waits for a check/ }))
    await expect(args.onOpen).toHaveBeenCalledWith('NCC-7')
  },
}

export const Tablet: Story = {
  args: { layout: 'tablet' },
  play: async ({ canvas }) => {
    const before = within(canvas.getByRole('region', { name: 'Before merge' }))
    await expect(before.queryByRole('columnheader', { name: 'Repository' })).toBeNull()
    await expect(before.queryByRole('columnheader', { name: 'Comments' })).toBeNull()
    await expect(before.getByText('example-app · #12')).toBeVisible()
  },
}

/** A group with no item is not drawn. */
export const OneGroup: Story = {
  args: { qa: { rows: rows.filter((r) => r.phase === 'afterMerge') } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('region', { name: 'Before merge' })).toBeNull()
    await expect(canvas.getByRole('region', { name: 'After merge' })).toBeVisible()
  },
}

export const Empty: Story = {
  args: { qa: { rows: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Nothing waits for your check')).toBeVisible()
  },
}

export const NotRead: Story = {
  args: { qa: { rows: [], notRead: 'QA items not read — the server answered 503' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('QA items not read — the server answered 503')
  },
}
