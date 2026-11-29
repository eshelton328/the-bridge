import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent } from 'storybook/test'
import { DriftGroupRows } from './DriftGroupRows.tsx'

const meta = {
  title: 'Pages/Projects/Blocks/DriftGroupRows',
  component: DriftGroupRows,
  args: {
    layout: 'desktop',
    groups: [
      {
        key: 'folder layout',
        title: 'Folder layout',
        meta: '2 problems',
        count: 2,
        findings: [
          'no commit-msg hook in sample-repo (run `ncc check --fix`)',
          'missing or stale projects/sample/CLAUDE.md (run `ncc check --fix`)',
        ],
      },
    ],
  },
} satisfies Meta<typeof DriftGroupRows>

export default meta
type Story = StoryObj<typeof meta>

/** An open group shows the command `ncc check` names as plain text, with no backticks (NCC-189). */
export const PlainCommands: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Folder layout/ }))
    await expect(
      canvas.getByText('no commit-msg hook in sample-repo (run ncc check --fix)', { exact: true }),
    ).toBeVisible()
    await expect(
      canvas.getByText('missing or stale projects/sample/CLAUDE.md (run ncc check --fix)', { exact: true }),
    ).toBeVisible()
    await expect(canvas.queryByText(/`/)).toBeNull()
  },
}
