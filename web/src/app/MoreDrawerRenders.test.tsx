import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '../index.css'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { afterRendering } from '../lib/rendering.ts'
import { testRender, unmountRendered } from '../lib/testRender.ts'
import { resetAllStores } from '../state/resetStores.ts'
import { routeTree } from './routeTree.gen.ts'
import { stubLiveServer } from './liveServerStub.ts'

// The tablet's More opens the More drawer (d-119) and renders no part of the
// page under it (NCC-186): the drawer reads its own open state
// (blocks/moreOpen.ts). With the state in the page's `ui`, the tap drew the
// whole Settings or Toolkit page again, a 50 to 80 ms task on a CPU slowed
// 4x. A real change of the page still renders its part, so the page is never
// a stale screen. The counts are each part's renders from the tap on.
const { renders, counted } = vi.hoisted(() => {
  const renders = { appearance: 0, richText: 0, listTools: 0 }
  type Module = Record<string, (props: object) => ReactNode>
  /** The module with its component `name` counting its renders in `renders[key]`. */
  const counted = (real: Module, name: string, key: keyof typeof renders): Module => ({
    ...real,
    [name]: (props: object) => ((renders[key] += 1), real[name]?.(props)),
  })
  return { renders, counted }
})
vi.mock('../pages/settings/blocks/AppearanceSection.tsx', async (original) =>
  counted(await original(), 'AppearanceSection', 'appearance'),
)
vi.mock('../pages/settings/blocks/RichTextSection.tsx', async (original) =>
  counted(await original(), 'RichTextSection', 'richText'),
)
vi.mock('../pages/toolkit/blocks/ToolkitListTools.tsx', async (original) =>
  counted(await original(), 'ToolkitListTools', 'listTools'),
)

stubLiveServer()
document.documentElement.classList.add('dark')
document.documentElement.dataset.pandaTheme = 'viewscreen'

afterEach(async () => {
  await unmountRendered()
  resetAllStores()
  await page.viewport(1512, 982)
})

/** Opens `path` at the tablet's width and waits for its tab bar. */
async function openTablet(path: string) {
  await page.viewport(820, 1180)
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [path] }) })
  const view = await testRender(<RouterProvider router={router} />)
  onTestFinished(view.unmount)
  await expect.poll(() => document.querySelector('[data-figma="tab bar"]')).not.toBeNull()
  await afterRendering()
}

/** Taps More and waits for the drawer, then closes it with Escape. Counts from the tap on. */
async function openAndCloseMore() {
  Object.assign(renders, { appearance: 0, richText: 0, listTools: 0 })
  await page
    .getByRole('tab', { name: 'More' })
    .or(page.getByRole('button', { name: 'More' }))
    .first()
    .click()
  const drawer = page.getByRole('dialog', { name: 'More' })
  await expect.element(drawer).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await expect.element(drawer).not.toBeInTheDocument()
  await afterRendering()
}

describe('the More drawer on the tablet (NCC-186)', () => {
  it('opens and closes on /settings with no render of its sections, which still render a change', async () => {
    await openTablet('/settings')
    await openAndCloseMore()
    expect(renders).toMatchObject({ appearance: 0, richText: 0 })
    const callouts = page.getByRole('switch', { name: 'Callouts' })
    await expect.element(callouts).toBeChecked()
    await page.getByText('Callouts', { exact: true }).click()
    await expect.element(callouts).not.toBeChecked()
    expect(renders.richText).toBeGreaterThan(0)
  })

  it('opens and closes on /toolkit with no render of its list, which still renders a search', async () => {
    await openTablet('/toolkit?source=fixtures')
    await openAndCloseMore()
    expect(renders.listTools).toBe(0)
    const search = page.getByLabelText('Search the toolkit').first()
    await userEvent.fill(search, 'review')
    await expect.element(search).toHaveValue('review')
    expect(renders.listTools).toBeGreaterThan(0)
  })
})
