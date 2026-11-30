import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, spyOn, within } from 'storybook/test'
import { token } from '../../../../styled-system/tokens/index.js'
import { frameSizeOf, frameSizes } from '../../../lib/screenMap.ts'
import type { Viewport } from '../../../lib/screenState.ts'
import { viewportForWidth } from '../../../lib/viewport.ts'
import { projectsStates } from '../states/index.ts'
import { projectsScreens } from '../states/screens.ts'
import { ProjectsScreen } from './ProjectsScreen.tsx'

// One story per state of the page (scripts/checkStates.ts). Each state is a
// PNG reference in references/projects/ (d-133): the fidelity tools render
// its story at the reference's size and mode. A story renders at the test
// runner's width, so these check the cards and the menu, not the bars;
// app/ProjectsHome.test.tsx checks the home at each width, with Projects selected.
const meta = {
  title: 'Pages/Projects/States',
  component: ProjectsScreen,
} satisfies Meta<typeof ProjectsScreen>

export default meta
type Story = StoryObj<typeof meta>
type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas']

/** What every state shows: the title with the count, New project, and the three cards in order, NCC-1701 pinned. */
async function expectHome(canvas: Canvas) {
  await expect(canvas.getByRole('heading', { name: /^Projects/ })).toBeVisible()
  await expect(canvas.getByText('3', { exact: true })).toBeVisible()
  await expect(canvas.getByRole('button', { name: 'New project' })).toBeVisible()
  const cards = canvas.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
  await expect(cards).toEqual(['NCC-1701', 'Pinpoint', 'omni'])
  await expect(canvas.getByText('Pinned')).toBeVisible()
  await expect(canvas.getByText(/^A Chrome extension that pins comments/)).toBeVisible()
}

export const MenuOpen: Story = {
  name: 'D10: The Projects home on the desktop with the Pinpoint menu open',
  args: { data: projectsStates.menuOpen.data, ui: projectsStates.menuOpen.ui, viewport: 'desktop' },
  play: async ({ canvas, canvasElement }) => {
    await expectHome(canvas)
    const menu = within(canvasElement.ownerDocument.body).getByRole('menu')
    await expect(within(menu).getByRole('menuitem', { name: 'Pin to top' })).toBeVisible()
    await expect(within(menu).getByRole('menuitem', { name: 'Edit details' })).toBeVisible()
  },
}

export const ProjectsTablet: Story = {
  name: 'T10: The Projects home on an iPad in portrait',
  args: { data: projectsStates.projectsTablet.data, ui: projectsStates.projectsTablet.ui, viewport: 'tablet' },
  play: async ({ canvas }) => {
    await expectHome(canvas)
    await expect(canvas.queryByRole('menu')).toBeNull()
  },
}

export const ProjectsTabletWide: Story = {
  name: 'T10b: The Projects home on an iPad in landscape',
  args: {
    data: projectsStates.projectsTabletWide.data,
    ui: projectsStates.projectsTabletWide.ui,
    viewport: 'tablet',
  },
  play: async ({ canvas, canvasElement }) => {
    await expectHome(canvas)
    await expect(canvas.queryByRole('menu')).toBeNull()
    // In landscape the header starts 24 down, as T10b draws it; in portrait (T10) 40.
    const home = canvasElement.querySelector('[data-figma="header"]')?.parentElement
    await expect(home === null || home === undefined ? '' : getComputedStyle(home).paddingTop).toBe('24px')
  },
}

export const ProjectsPhone: Story = {
  name: 'M10: The Projects home on the phone',
  args: { data: projectsStates.projectsPhone.data, ui: projectsStates.projectsPhone.ui, viewport: 'phone' },
  play: async ({ canvas }) => {
    await expectHome(canvas)
    await expect(canvas.getByRole('button', { name: 'Actions for omni' })).toBeInTheDocument()
  },
}

/** What a project's page shows (R4): Back to Projects, the name, Quick chat and the tabs Overview, Repositories, Architecture, QA and Ideas. */
async function expectProject(canvas: Canvas) {
  await expect(canvas.getByRole('button', { name: 'Back to Projects' })).toBeVisible()
  await expect(canvas.getByRole('heading', { level: 1, name: 'NCC-1701' })).toBeVisible()
  await expect(canvas.getByRole('button', { name: 'Quick chat' })).toBeVisible()
  await expect(canvas.getAllByRole('tab').map((t) => t.textContent)).toEqual([
    'Overview',
    'Repositories',
    'Architecture',
    'QA',
    'Ideas',
  ])
  await expect(canvas.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
}

export const ProjectOverview: Story = {
  name: "D01: NCC-1701's page on the desktop, on its Overview tab",
  args: { data: projectsStates.projectOverview.data, ui: projectsStates.projectOverview.ui, viewport: 'desktop' },
  play: async ({ canvas, canvasElement }) => {
    await expectProject(canvas)
    // The panels sit in the Overview tab's panel, and each Inbox row's kind tile is named.
    const panelId = canvas.getByRole('tab', { name: 'Overview' }).getAttribute('aria-controls')
    await expect(panelId).toBeTruthy()
    const named = canvasElement.ownerDocument.getElementById(panelId ?? '')
    await expect(named).not.toBeNull()
    if (named === null) return
    const panel = within(named)
    await expect(panel.getByRole('heading', { level: 2, name: /^Inbox/ })).toBeVisible()
    await expect(panel.getByRole('heading', { level: 2, name: /^Queue/ })).toBeVisible()
    for (const kind of ['Question', 'Action', 'Review']) {
      await expect(panel.getByRole('img', { name: kind })).toBeVisible()
    }
    // Context drift draws D01's groups, each repository's then the folder layout's, and no backtick (NCC-189; the
    // command shown plain is DriftGroupRows' story).
    const drift = within(panel.getByRole('region', { name: 'Context drift' }))
    for (const title of ['the-bridge', 'component-library-1701', 'Folder layout']) {
      await expect(drift.getByText(title, { exact: true })).toBeVisible()
    }
    await expect(drift.queryByText(/`/)).toBeNull()
  },
}

export const ProjectOverviewTablet: Story = {
  name: "T01: NCC-1701's page on an iPad in portrait, on its Overview tab",
  args: {
    data: projectsStates.projectOverviewTablet.data,
    ui: projectsStates.projectOverviewTablet.ui,
    viewport: 'tablet',
  },
  play: async ({ canvas }) => {
    await expectProject(canvas)
  },
}

export const ProjectOverviewTabletWide: Story = {
  name: "T01b: NCC-1701's page on an iPad in landscape, on its Overview tab",
  args: {
    data: projectsStates.projectOverviewTabletWide.data,
    ui: projectsStates.projectOverviewTabletWide.ui,
    viewport: 'tablet',
  },
  play: async ({ canvas }) => {
    await expectProject(canvas)
  },
}

export const ProjectOverviewPhone: Story = {
  name: "M01: NCC-1701's page on the phone, on its Overview tab",
  args: {
    data: projectsStates.projectOverviewPhone.data,
    ui: projectsStates.projectOverviewPhone.ui,
    viewport: 'phone',
  },
  play: async ({ canvas }) => {
    await expectProject(canvas)
  },
}

export const ProjectRepositories: Story = {
  name: "D02: NCC-1701's page on the desktop, on its Repositories tab",
  args: {
    data: projectsStates.projectRepositories.data,
    ui: projectsStates.projectRepositories.ui,
    viewport: 'desktop',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('tab', { name: 'Repositories' })).toHaveAttribute('aria-selected', 'true')
    await expect(canvas.getByRole('heading', { level: 2, name: 'the-bridge' })).toBeVisible()
    await expect(canvas.getByRole('heading', { level: 2, name: 'component-library-1701' })).toBeVisible()
    // The stat tiles, with D02's numbers: the five of the desktop, CI run time too.
    for (const text of ['75%', '70 of 93 runs', 'median · p90 4.9 h', '39 worktrees', '88%', '85 worktrees']) {
      await expect(canvas.getByText(text)).toBeVisible()
    }
    await expect(canvas.getAllByText('CI run time')).toHaveLength(2)
    await expect(canvas.getAllByRole('link', { name: 'View on GitHub' })).toHaveLength(2)
    // The panels, with D02's words: Open PRs, CI jobs and Context drift on each card.
    for (const text of [
      "Open a chat's actions from the home list on a hold or its ⋯",
      '#359',
      'Failing',
      'Draft',
      '11 more jobs, each 3.2 min or less. Medians of the last 6 green runs.',
      '3 more jobs, each 0.1 min or less. Medians of the last 10 green runs.',
      'Checked in worktree lib-beta-133 · 9ddca96a.',
      'web/src/pages/workspaces/AGENTS.md · server/src/adapters/AGENTS.md',
      '13 findings',
      '1 finding',
    ]) {
      await expect(canvas.getByText(text)).toBeVisible()
    }
    await expect(canvas.getAllByRole('button', { name: 'Run check' })).toHaveLength(2)
  },
}

/** A Repositories frame on a tablet or phone: its device, its width and whether it draws the desktop's row of five tiles. */
type RepositoryFrame = { device: Exclude<Viewport, 'desktop'>; width: number; wide: boolean }

/**
 * What a Repositories state on a tablet or phone shows at the canvas's width. Its story plays at Storybook's desktop
 * width, where the screen draws D02's row, and at its frame size in ProjectsDevicePlays.test.tsx, where it draws its
 * frame: T02b the desktop's row (five tiles, CI run time too, Open PRs beside CI jobs), T02 and M02 four tiles with a
 * run's minutes in the CI jobs line. A list as wide as `shell.detailWide` takes the desktop's row (useWideCards).
 */
async function expectRepositoryPanels(canvas: Canvas, canvasElement: HTMLElement, frame: RepositoryFrame) {
  await expect(canvas.getByRole('tab', { name: 'Repositories' })).toHaveAttribute('aria-selected', 'true')
  const layout = viewportForWidth(canvasElement.clientWidth)
  const listWidth = canvas.getByRole('list', { name: 'Repositories' }).clientWidth
  const wide =
    layout === 'desktop' || (layout === 'tablet' && listWidth >= Number.parseFloat(token('sizes.shell.detailWide')))
  if (canvasElement.clientWidth === frame.width) {
    await expect(layout).toBe(frame.device)
    await expect(wide).toBe(frame.wide)
  }
  const phone = layout === 'phone'
  // The CI run time tile of each card, in the desktop's row only.
  for (const repo of ['the-bridge', 'component-library-1701']) {
    const card = within(canvas.getByRole('region', { name: repo }))
    await expect(card.queryAllByText('CI run time')).toHaveLength(wide ? 1 : 0)
  }
  await expect(canvas.getAllByRole('link', { name: phone ? 'GitHub' : 'View on GitHub' })).toHaveLength(2)
  await expect(canvas.getByText('Move the component library to 1.0.0-beta.133')).toBeVisible()
  await expect(
    canvas.getByText(
      wide
        ? '11 more jobs, each 3.2 min or less. Medians of the last 6 green runs.'
        : '11 more jobs, each 3.2 min or less. Medians of the last 6 green runs; a run takes 6.9 min.',
    ),
  ).toBeVisible()
  await expect(canvas.getAllByText('Over the line limit')).toHaveLength(2)
  await expect(canvas.queryAllByText('src/shell/AGENTS.md · src/parts/AGENTS.md')).toHaveLength(phone ? 0 : 1)
}

export const ProjectRepositoriesTablet: Story = {
  name: "T02: NCC-1701's page on an iPad in portrait, on its Repositories tab",
  args: {
    data: projectsStates.projectRepositoriesTablet.data,
    ui: projectsStates.projectRepositoriesTablet.ui,
    viewport: 'tablet',
  },
  play: async ({ canvas, canvasElement }) => {
    await expectRepositoryPanels(canvas, canvasElement, {
      device: 'tablet',
      width: frameSizes.tablet.width,
      wide: false,
    })
  },
}

export const ProjectRepositoriesTabletWide: Story = {
  name: "T02b: NCC-1701's page on an iPad in landscape, on its Repositories tab",
  args: {
    data: projectsStates.projectRepositoriesTabletWide.data,
    ui: projectsStates.projectRepositoriesTabletWide.ui,
    viewport: 'tablet',
  },
  play: async ({ canvas, canvasElement }) => {
    const { width } = frameSizeOf(projectsScreens.repositoriesWide, 'tablet')
    await expectRepositoryPanels(canvas, canvasElement, { device: 'tablet', width, wide: true })
  },
}

export const ProjectRepositoriesPhone: Story = {
  name: "M02: NCC-1701's page on the phone, on its Repositories tab",
  args: {
    data: projectsStates.projectRepositoriesPhone.data,
    ui: projectsStates.projectRepositoriesPhone.ui,
    viewport: 'phone',
  },
  play: async ({ canvas, canvasElement }) => {
    await expectRepositoryPanels(canvas, canvasElement, { device: 'phone', width: frameSizes.phone.width, wide: false })
  },
}

/** What every QA state shows: the search, the chips with their counts and both groups with their items. */
async function expectQa(canvas: Canvas) {
  await expect(canvas.getByRole('searchbox', { name: 'Search QA' })).toBeVisible()
  await expect(canvas.getByRole('button', { name: /^the-bridge/ })).toBeVisible()
  const before = canvas.getByRole('region', { name: 'Before merge' })
  await expect(within(before).getAllByRole('button', { name: 'Launch' })).toHaveLength(3)
  // Off until the server has the launch and stop routes (NCC-202).
  await expect(within(before).getByRole('button', { name: 'Stop' })).toBeDisabled()
  await expect(within(before).getByRole('button', { name: 'Stop all' })).toBeDisabled()
  // Each off control says why, with its issue (brain fadac23).
  await expect(within(before).getByRole('button', { name: 'Stop all' })).toHaveAccessibleDescription(/NCC-202/)
  await expect(within(before).getByText(/off until NCC-202/)).toBeVisible()
  const after = canvas.getByRole('region', { name: 'After merge' })
  await expect(within(after).getAllByRole('link', { name: 'Open' })).toHaveLength(2)
}

export const QaTab: Story = {
  name: "D06: NCC-1701's page on the desktop, on its QA tab",
  args: { data: projectsStates.qaTab.data, ui: projectsStates.qaTab.ui, viewport: 'desktop' },
  play: async ({ canvas }) => {
    await expectQa(canvas)
    await expect(canvas.getByText('40 min ago')).toBeVisible()
    const before = within(canvas.getByRole('region', { name: 'Before merge' }))
    await expect(before.getByRole('columnheader', { name: 'Asked' })).toHaveAttribute('aria-sort', 'descending')
  },
}

export const QaTabTablet: Story = {
  name: "T06: NCC-1701's page on an iPad in portrait, on its QA tab",
  args: { data: projectsStates.qaTabTablet.data, ui: projectsStates.qaTabTablet.ui, viewport: 'tablet' },
  play: async ({ canvas }) => {
    await expectQa(canvas)
  },
}

export const QaTabTabletWide: Story = {
  name: "T06b: NCC-1701's page on an iPad in landscape, on its QA tab",
  args: { data: projectsStates.qaTabTabletWide.data, ui: projectsStates.qaTabTabletWide.ui, viewport: 'tablet' },
  play: async ({ canvas }) => {
    await expectQa(canvas)
  },
}

const scrollSpy: { current?: ReturnType<typeof spyOn> } = {}

export const QaTabPhone: Story = {
  name: "M06: NCC-1701's page on the phone, on its QA tab",
  args: { data: projectsStates.qaTabPhone.data, ui: projectsStates.qaTabPhone.ui, viewport: 'phone' },
  // The tab row scrolls QA into view on its own; scrollIntoView would also scroll the page (Codex review of #680).
  beforeEach: () => {
    scrollSpy.current = spyOn(Element.prototype, 'scrollIntoView')
    return () => {
      scrollSpy.current?.mockRestore()
    }
  },
  play: async ({ canvas }) => {
    await expectQa(canvas)
    await expect(scrollSpy.current).not.toHaveBeenCalled()
    const row = canvas.getByRole('tablist').getBoundingClientRect()
    const qa = canvas.getByRole('tab', { name: 'QA' }).getBoundingClientRect()
    await expect(qa.right).toBeLessThanOrEqual(row.right + 1)
    // The purpose has commas; on M06 the background stars can fall on them in a render.
    await expect(canvas.getByText(/thinking, learning, managing projects and directing AI agents, plus/)).toBeVisible()
  },
}

/** What every idea page state shows: the head, the text, the action card, the questions and the links. */
async function expectIdea(canvas: Canvas) {
  await expect(canvas.getByRole('heading', { name: 'Speech to text in the-bridge', level: 2 })).toBeVisible()
  await expect(canvas.getByText('from your chat on 23 Nov')).toBeVisible()
  await expect(canvas.getByText('area/the-bridge')).toBeVisible()
  await expect(canvas.getByRole('heading', { name: 'Requirements from the owner' })).toBeVisible()
  await expect(canvas.getByRole('button', { name: 'Chat about this idea' })).toBeVisible()
  await expect(canvas.getByRole('button', { name: 'Make a feature' })).toBeDisabled()
  await expect(canvas.getByText('Make a feature (NCC-199) and Park (NCC-200) are not built yet.')).toBeVisible()
  await expect(canvas.getByRole('region', { name: 'Open questions' })).toHaveTextContent('Where the word list')
  await expect(canvas.getByText('Rapid prototype lab')).toBeVisible()
  await expect(canvas.getByText('d-112 Push and machine load')).toBeVisible()
  await expect(canvas.getAllByText('Decision · no page yet (NCC-201)')).toHaveLength(2)
}

export const IdeaPage: Story = {
  name: 'D09: The page of the idea "Speech to text in the-bridge" on the desktop',
  args: { data: projectsStates.ideaPage.data, ui: projectsStates.ideaPage.ui, viewport: 'desktop' },
  play: async ({ canvas }) => {
    await expectIdea(canvas)
  },
}

export const IdeaPageTabletWide: Story = {
  name: 'T09b: The page of the idea "Speech to text in the-bridge" on an iPad in landscape',
  args: { data: projectsStates.ideaPageTabletWide.data, ui: projectsStates.ideaPageTabletWide.ui, viewport: 'tablet' },
  play: async ({ canvas }) => {
    await expectIdea(canvas)
  },
}

export const IdeaPageTablet: Story = {
  name: 'T09: The page of the idea "Speech to text in the-bridge" on an iPad in portrait',
  args: { data: projectsStates.ideaPageTablet.data, ui: projectsStates.ideaPageTablet.ui, viewport: 'tablet' },
  play: async ({ canvas }) => {
    await expectIdea(canvas)
  },
}

export const IdeaPagePhone: Story = {
  name: 'M09: The page of the idea "Speech to text in the-bridge" on the phone',
  args: { data: projectsStates.ideaPagePhone.data, ui: projectsStates.ideaPagePhone.ui, viewport: 'phone' },
  play: async ({ canvas }) => {
    await expectIdea(canvas)
  },
}
