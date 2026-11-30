import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, fn } from 'storybook/test'
import type { IdeaRow, IdeasView } from '../types.ts'
import { IdeasList, type IdeasListProps } from './IdeasList.tsx'

const words = {
  ideas: 'Ideas',
  noIdeas: 'No ideas yet',
  ideaKinds: { idea: 'Idea', proposal: 'Proposal', audit: 'Audit' },
  ideaStates: {
    open: 'Open',
    'in-design': 'In design',
    'needs-you': 'Needs you',
    decided: 'Decided',
    parked: 'Parked',
  },
  ideaTools: {
    search: 'Search ideas',
    chips: 'Filter by tag',
    newIdea: 'New idea',
    newIdeaLater: 'Comes with increment four (NCC-215)',
    sorts: { updated: 'Updated', title: 'Idea', kind: 'Kind', state: 'State' },
    tags: 'Tags',
    noMatch: 'No idea matches',
  },
}
const row: IdeaRow = {
  id: 'sample-1',
  title: 'Sample idea about speech',
  summary: 'Talk to a chat from the phone.',
  tags: ['voice'],
  kind: 'idea',
  state: 'in-design',
  updated: 'Today',
}

/** The list with its view kept here, as the page keeps it. */
function KeptIdeasList(args: IdeasListProps) {
  const [view, setView] = useState<IdeasView | undefined>(args.view)
  return (
    <IdeasList
      {...args}
      view={view}
      onViewChange={(next) => {
        setView(next)
        args.onViewChange?.(next)
      }}
    />
  )
}

const meta = {
  title: 'Pages/Projects/Blocks/IdeasList',
  component: IdeasList,
  render: (args) => <KeptIdeasList {...args} />,
  args: { words, layout: 'desktop', onOpen: fn(), onViewChange: fn(), ideas: { rows: [row] } },
} satisfies Meta<typeof IdeasList>

export default meta
type Story = StoryObj<typeof meta>

/** The first cell's text of each body row: the title over the summary. */
const titles = (canvas: HTMLElement) =>
  [...canvas.querySelectorAll('tbody tr')].map((r) => r.querySelector('td')?.textContent ?? '')

export const Rows: Story = {
  play: async ({ canvas, canvasElement, args, userEvent }) => {
    // The heading with the count beside it (D08 262:2).
    await expect(canvas.getByRole('heading', { name: 'Ideas', level: 2 }).parentElement).toHaveTextContent('Ideas1')
    await expect(canvas.getByRole('columnheader', { name: 'Tags' })).toBeVisible()
    await expect(titles(canvasElement)).toEqual(['Sample idea about speechTalk to a chat from the phone.'])
    await expect(canvas.getByText('In design')).toBeVisible()
    // New idea is drawn as the frames have it, but off; its wrapper names the reason (NCC-215).
    await expect(canvas.getByRole('button', { name: 'New idea' })).toBeDisabled()
    await expect(canvas.getByLabelText(/^New idea: Comes with increment four \(NCC-215\)/)).toHaveAttribute(
      'tabindex',
      '0',
    )
    await expect(canvas.getByText('voice', { selector: 'span' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: /^Sample idea about speech/ }))
    await expect(args.onOpen).toHaveBeenCalledWith('sample-1')
  },
}

const long = 'A summary much longer than the Idea column, so the table cuts it to one line with an ellipsis.'

/** A cut summary: the row's button owns its tooltip, so the text has no tab stop and a press on it opens the idea. */
export const LongSummary: Story = {
  args: { ideas: { rows: [{ ...row, summary: long.repeat(3) }] } },
  play: async ({ canvas, canvasElement }) => {
    const text = canvas.getByText(long.repeat(3))
    await expect(text).not.toHaveAttribute('tabindex')
    const box = text.getBoundingClientRect()
    const hit = canvasElement.ownerDocument.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    await expect(canvas.getByRole('button', { name: /^Sample idea about speech/ }).contains(hit)).toBe(true)
  },
}

export const Empty: Story = {
  args: { ideas: { rows: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No ideas yet')).toBeVisible()
  },
}

export const NotRead: Story = {
  args: { ideas: { rows: [], notRead: 'Ideas not read — the server answered 500' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Ideas not read — the server answered 500')
  },
}

const three: IdeaRow[] = [
  row,
  { ...row, id: 'sample-2', title: 'Another idea about tags', summary: '', tags: [], kind: 'proposal', state: 'open' },
  {
    ...row,
    id: 'sample-3',
    title: 'Bridge audit of the library',
    summary: '',
    tags: ['audit', 'voice'],
    kind: 'audit',
    state: 'parked',
  },
]

export const Sorted: Story = {
  args: { ideas: { rows: three } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const first = () => titles(canvasElement).map((t) => t.slice(0, 7))
    await expect(first()).toEqual(['Sample ', 'Another', 'Bridge '])
    await userEvent.click(canvas.getByRole('button', { name: /^Idea/ }))
    await expect(first()).toEqual(['Another', 'Bridge ', 'Sample '])
    await expect(canvas.getByRole('columnheader', { name: /^Idea/ })).toHaveAttribute('aria-sort', 'ascending')
    await userEvent.click(canvas.getByRole('button', { name: /^Idea/ }))
    await expect(first()).toEqual(['Sample ', 'Bridge ', 'Another'])
  },
}

export const Searched: Story = {
  args: { ideas: { rows: three } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    // The status line is in the page before any search, so a screen reader hears it when it fills.
    await expect(canvas.getByRole('status')).toHaveTextContent('')
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search ideas' }), 'parked')
    await expect(titles(canvasElement)).toEqual(['Bridge audit of the library'])
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search ideas' }), ' nothing')
    await expect(canvas.getByRole('status')).toHaveTextContent('No idea matches')
  },
}

export const Chips: Story = {
  args: { ideas: { rows: three } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    // One chip per tag with its count, the most first (D08 262:151).
    const group = canvas.getByRole('group', { name: 'Filter by tag' })
    await expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['voice2', 'audit1'])
    await userEvent.click(canvas.getByRole('button', { name: /^audit/ }))
    await expect(titles(canvasElement)).toEqual(['Bridge audit of the library'])
  },
}

export const Phone: Story = {
  args: { ideas: { rows: three }, layout: 'phone' },
  play: async ({ canvas, args, userEvent }) => {
    // M08 265:131: a card per idea, the state's pill, the kind and the day on its meta line.
    const cards = canvas.getByRole('list', { name: 'Ideas' })
    await expect(cards.querySelectorAll('li')).toHaveLength(3)
    await expect(canvas.queryByRole('table')).toBeNull()
    await expect(canvas.getAllByText('Today')).toHaveLength(3)
    await userEvent.click(canvas.getByRole('button', { name: 'Another idea about tags' }))
    await expect(args.onOpen).toHaveBeenCalledWith('sample-2')
  },
}
