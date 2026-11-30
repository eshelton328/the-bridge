import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { IdeaLinks } from './IdeaLinks.tsx'

const ideaPage = {
  links: 'Links',
  linkKinds: { idea: 'Idea', decision: 'Decision', feature: 'Feature' },
  notBuilt: { link: 'no page yet (NCC-201)' },
}

const meta = {
  title: 'Pages/Projects/Blocks/IdeaLinks',
  component: IdeaLinks,
  args: {
    words: ideaPage,
    onOpen: fn(),
    links: [
      { kind: 'idea', title: 'Sample prototype lab', ideaId: 'sample-2' },
      { kind: 'decision', title: 'd-001 A sample decision' },
      { kind: 'feature', title: 'f-001 A sample feature' },
    ],
  },
} satisfies Meta<typeof IdeaLinks>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByText('Decision · no page yet (NCC-201)')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Sample prototype lab' }))
    await expect(args.onOpen).toHaveBeenCalledWith('sample-2')
    await expect(canvas.queryByRole('button', { name: 'd-001 A sample decision' })).toBeNull()
    await expect(canvas.queryByRole('button', { name: 'f-001 A sample feature' })).toBeNull()
    await expect(canvas.getByText('Feature · no page yet (NCC-201)')).toBeVisible()
  },
}

export const None: Story = {
  args: { links: [] },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toBe('')
  },
}
