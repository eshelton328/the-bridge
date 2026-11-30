// Projects D06 (references/projects/D06, Figma yJaVpShE9RVoQwUeUBnMQ4 node 256:2, d-135): NCC-1701's page on the
// desktop, on its QA tab: four items before merge (one running, one blocked by CI) and two after merge, asked
// between 40 minutes and a day before the read. The issue IDs of the items before merge are not in the frame.
// The other data is D10's.
import type { QaItem } from '@bridge/contract'
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'

const readAt = '2026-11-28T12:00:00.000Z'
const hoursAgo = (h: number) => new Date(Date.parse(readAt) - h * 3_600_000).toISOString()
const item = (issue: string, title: string, rest: Partial<QaItem>): QaItem => ({
  issue,
  title,
  phase: 'beforeMerge',
  repository: 'the-bridge',
  pr: null,
  status: 'waiting',
  worktree: 'stopped',
  comments: 0,
  askedAt: null,
  issueUrl: `https://linear.app/example/issue/${issue}`,
  launch: { url: null, blocked: null },
  ...rest,
})

/** D06's rows; the QA states share them. */
export const qaRows = {
  readAt,
  rows: [
    item('NCC-201', "Open a chat's actions from the home list on a hold or its ⋯", {
      pr: 273,
      worktree: 'running',
      comments: 2,
      askedAt: hoursAgo(2),
    }),
    item('NCC-202', 'Show the release badge next to the repository name', {
      pr: 541,
      status: 'changesRequested',
      comments: 3,
      askedAt: hoursAgo(24),
    }),
    item('NCC-203', 'Move the component library to 1.0.0-beta.133', { pr: 535, askedAt: hoursAgo(40 / 60) }),
    item('NCC-204', 'Keep a pinned body on track when its footer grows', {
      repository: 'component-library-1701',
      pr: 359,
      status: 'ciFailing',
      askedAt: hoursAgo(5),
      launch: { url: null, blocked: 'ciFailing' },
    }),
    item('NCC-212', 'QA on main: Workspaces', { phase: 'afterMerge', worktree: 'servedApp', askedAt: hoursAgo(3) }),
    item('NCC-198', 'R76: The keyboard moves the chat too much', {
      phase: 'afterMerge',
      worktree: 'servedApp',
      comments: 1,
      askedAt: hoursAgo(24),
    }),
  ],
}

export const qaTab = {
  title: "NCC-1701's page on the desktop, on its QA tab",
  frames: [{ id: 'D06', node: '256:2', viewport: 'desktop' }],
  data: { ...menuOpen.data, qa: qaRows },
  ui: { open: 'ncc-1701', tab: 'qa' },
} satisfies ScreenState<ProjectsData, ProjectsUi>
