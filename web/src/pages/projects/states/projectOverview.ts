// Projects D01 (references/projects/D01, a PNG reference of the saved design
// render ov-D01.dc.html, d-133): NCC-1701's page on the desktop, on its
// Overview tab: Back to Projects, the letter tile, the name, the purpose,
// Quick chat and the tabs Overview and Ideas, and the Inbox and Queue panels
// (R5, R6) with D01's rows, and Context drift (R9) with findings of its kind.
// The other data is D10's.
import type { ScreenState } from '../../../lib/screenState.ts'
import type { ProjectsData, ProjectsUi } from '../types.ts'
import { menuOpen } from './menuOpen.ts'

const ask = (kind: 'question' | 'action' | 'review', title: string, age: string) => ({
  kind,
  title,
  meta: 'ncc-1701',
  age,
})
const pr = (meta: string, title: string, status: 'draft' | 'ciFailed' | 'inReview') => ({ meta, title, status })

// D01's panels: the three requests that need the owner, 17 chats to review (closed, so only counted) and the PRs;
// the overview states share them.
export const overviewRows = {
  inbox: {
    needsYou: [
      ask('question', 'Context bar: another way to show context use?', '5d'),
      ask('action', 'Terminal output from herdr in the-bridge (slice 3c)', '6d'),
      ask('review', 'Review the Storybook after the fidelity loop', '8d'),
    ],
    toReview: Array.from({ length: 17 }, (_, n) => ask('review', `Chat ${String(n + 1)}`, '1h')),
  },
  queue: {
    inProgress: [
      pr('the-bridge#535', 'Move the-bridge to library 1.0.0-beta.133', 'inReview'),
      pr('component-library-1701#359', 'Keep a pinned body on track when its footer grows', 'ciFailed'),
      pr('component-library-1701#357', 'Fade a thread line under the composer in a dock move', 'draft'),
    ],
  },
  // The check's line for each finding, and D01's groups below.
  drift: {
    title: 'Context drift',
    checked: 'Checked 12m ago',
    scope: 'AGENTS.md length, links and folder layout.',
    findings: [
      'not a git clone: projects/ncc-1701/verify-move.log (only <repo>/ and <repo>-worktrees/ go here)',
      'no commit-msg hook in component-library-1701 (run `ncc check --fix`)',
      'missing or stale projects/pinpoint/CLAUDE.md (run `ncc check --fix`)',
    ],
    run: 'Run check',
    running: 'Checking…',
    // D01's groups: each repository's AGENTS.md findings by kind, then the folder layout's (d-135).
    groups: [
      {
        key: 'the-bridge',
        title: 'the-bridge',
        meta: '13\u00a0too\u00a0long ·\u00a02\u00a0old\u00a0links ·\u00a02\u00a0not\u00a0needed',
        count: 17,
        findings: [],
      },
      {
        key: 'component-library-1701',
        title: 'component-library-1701',
        meta: '3\u00a0too\u00a0long ·\u00a01\u00a0old\u00a0links',
        count: 4,
        findings: [],
      },
      {
        key: 'folder layout',
        title: 'Folder layout',
        meta: 'projects/ncc-1701/verify-move.log',
        count: 1,
        findings: ['not a git clone: projects/ncc-1701/verify-move.log (only <repo>/ and <repo>-worktrees/ go here)'],
      },
    ],
  },
  // D01's Chats table: page 1 word for word; page 2 (the frame draws none) keeps its area counts.
  chats: {
    rows: (
      [
        ['Toolkit harness rules and skills', 89, 'toolkit', 'builder', 'idle'],
        ['AppShell ScrollFrame keyboard handoff', 15, 'library', 'builder', 'done'],
        ['bridge-artifacts', 44, 'bridge', 'builder', 'done'],
        ['bridge-coord', 68, 'bridge', 'coordinator', 'done'],
        ['bridge-explainer', 11, 'bridge', 'audit', 'done'],
        ['bridge-header-lab', 90, 'bridge', 'builder', 'done'],
        ['bridge-inbox', 76, 'bridge', 'builder', 'done'],
        ['bridge-loading', 83, 'bridge', 'builder', 'done'],
        ['bridge-richtext', 80, 'bridge', 'builder', 'done'],
        ['bridge-settings', 47, 'bridge', 'builder', 'done'],
        ['bridge-shell', 52, 'bridge', 'builder', 'done'],
        ['bridge-toolkit', 38, 'bridge', 'builder', 'done'],
        ['bridge-workbench', 61, 'bridge', 'builder', 'done'],
        ['bridge-workspaces', 29, 'bridge', 'builder', 'done'],
        ['library-datatable', 72, 'library', 'builder', 'done'],
        ['library-tokens', 24, 'library', 'builder', 'done'],
        ['harness-hooks', 33, 'harness', 'builder', 'done'],
        ['harness-memory', 18, 'harness', 'builder', 'done'],
      ] as const
    ).map(([title, context, area, role, status]) => ({
      ...{ id: `ncc-1701/${title}`, title, workspace: 'ncc-1701', status, kind: 'claude' as const },
      ...{ model: 'Opus 5.5', context, tags: [`area/${area}`, `role/${role}`] },
    })),
  },
}

export const projectOverview = {
  title: "NCC-1701's page on the desktop, on its Overview tab",
  frames: [{ id: 'D01', node: 'ov-D01.dc.html', viewport: 'desktop' }],
  data: { ...menuOpen.data, overview: overviewRows },
  ui: { open: 'ncc-1701' },
} satisfies ScreenState<ProjectsData, ProjectsUi>
