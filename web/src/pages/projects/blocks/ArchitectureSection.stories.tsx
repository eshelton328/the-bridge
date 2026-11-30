import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { ArchitectureSection } from './ArchitectureSection.tsx'

const meta = {
  title: 'Pages/Projects/Blocks/ArchitectureSection',
  component: ArchitectureSection,
  args: { title: 'Parts', count: 2, layout: 'desktop', children: 'Sample rows' },
} satisfies Meta<typeof ArchitectureSection>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Parts' })).toBeVisible()
    await expect(canvas.getByText('2', { exact: true })).toBeVisible()
    await expect(canvas.getByRole('region', { name: 'Parts' }).textContent).toContain('Sample rows')
  },
}

export const WithAction: Story = {
  args: { title: 'Stack', count: undefined, layout: 'phone', action: <span>From package.json</span> },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Stack' })).toBeVisible()
    await expect(canvas.getByText('From package.json')).toBeVisible()
  },
}
