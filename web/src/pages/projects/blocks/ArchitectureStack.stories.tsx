import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { ArchitectureStack } from './ArchitectureStack.tsx'

const meta = {
  title: 'Pages/Projects/Blocks/ArchitectureStack',
  component: ArchitectureStack,
  args: {
    stack: [
      { name: 'Runtime', badges: ['react', 'zod'] },
      { name: 'Build', badges: ['vite'] },
    ],
    title: 'Stack',
    source: 'From package.json',
    layout: 'desktop',
  },
} satisfies Meta<typeof ArchitectureStack>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Stack' })).toBeVisible()
    await expect(canvas.getByText('From package.json')).toBeVisible()
    await expect(canvas.getByRole('region', { name: 'Runtime' }).textContent).toContain('zod')
  },
}
