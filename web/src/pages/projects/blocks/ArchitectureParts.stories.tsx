import type { ArchitecturePart } from '@bridge/contract'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { ArchitectureParts } from './ArchitectureParts.tsx'

const parts: ArchitecturePart[] = [
  {
    id: 'example-app/web',
    name: 'example-app web',
    shape: 'webApp',
    ours: true,
    typeLine: 'Web app · React',
    boundary: 'm0',
    where: 'example-app · web/',
  },
  {
    id: 'repo.example-lib',
    name: 'example-lib',
    shape: 'package',
    ours: true,
    typeLine: 'npm package',
    where: 'its own repository · npm package',
  },
  {
    id: 'fact.proxy',
    name: 'Sample proxy',
    shape: 'service',
    ours: false,
    typeLine: 'Proxy · HTTPS',
    boundary: 'm0',
    where: 'serves the web app to the phone',
  },
]

const meta = {
  title: 'Pages/Projects/Blocks/ArchitectureParts',
  component: ArchitectureParts,
  args: {
    title: 'Parts',
    parts,
    repositories: ['example-app', 'example-lib'],
    layout: 'desktop',
    onScopeChange: fn(),
  },
} satisfies Meta<typeof ArchitectureParts>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText('3')).toBeVisible()
    await expect(canvas.getByText('example-app · web/')).toBeVisible()
    // A part of a repository is a button that opens its scope; a part of none is not a button.
    await expect(canvas.getAllByRole('button')).toHaveLength(2)
    await userEvent.click(canvas.getByRole('button', { name: /example-lib/ }))
    await expect(args.onScopeChange).toHaveBeenCalledWith('example-lib')
    await expect(canvas.getByText('Sample proxy').closest('button')).toBeNull()
  },
}

export const Phone: Story = {
  args: { layout: 'phone' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('serves the web app to the phone')).toBeVisible()
  },
}
