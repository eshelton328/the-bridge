// Increment three QA routes: Launch, Stop, Stop all, clean/touch, drafts and Submit review (R7–R20).
import {
  MachineId,
  ProjectSlug,
  QaItemDetailResponse,
  QaListResponse,
  QaReviewResponse,
  tailnetSuffix,
} from '@bridge/contract'
import { ok } from '@bridge/shared'
import { describe, expect, it } from 'vitest'
import { createFakeAgents } from '../adapters/fakeAgents.ts'
import { createFakeLinear } from '../adapters/fakeLinear.ts'
import { createFakeQaHelper } from '../adapters/qaHelperClient.ts'
import { createApp } from '../app.ts'
import { createLogger } from '../logger.ts'
import type { BrainProjects, ProjectRecord } from '../services/projects.ts'
import { createQa } from '../services/qa.ts'

const owner = 'owner@example.test'
const log = createLogger({ write: () => undefined }, 'fatal')
const slug = ProjectSlug.parse('demo')
const headers = { 'Content-Type': 'application/json', 'Tailscale-User-Login': owner }

const record: ProjectRecord = {
  slug,
  name: 'Demo',
  purpose: 'Test',
  icon: null,
  repositories: [{ id: 'the-bridge', role: 'App', github: { owner: 'org', name: 'the-bridge' } }],
  linearTeam: 'NCC',
}

const brain: BrainProjects = {
  list: () => Promise.resolve(ok([record])),
  ideas: () => Promise.resolve(ok([])),
}

describe('QA Launch, Stop, Cleanup, Drafts & Submit review (R7–R20)', () => {
  const setup = () => {
    const linear = createFakeLinear({
      NCC: [
        {
          key: 'NCC-42',
          title: 'Add QA buttons',
          url: 'https://linear.app/example/issue/ncc-42',
          state: 'QA',
          labels: ['Branch'],
          comments: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              body: 'QA check\nOwner: bridge-worker\nRepository: the-bridge\nPR: 99\n1. Open QA tab\n2. Click Launch',
              createdAt: '2026-11-30T10:00:00.000Z',
              parentId: null,
            },
          ],
        },
      ],
    })
    const helper = createFakeQaHelper([
      // A stale launch whose issue left QA should be cleaned on GET /qa (R20).
      { issue: 'NCC-10', repo: 'the-bridge', state: 'running', url: `https://qa-host${tailnetSuffix}:5199` },
    ])
    const events: string[] = []
    const qa = createQa({
      brain,
      linear,
      helper,
      methods: { read: () => Promise.resolve(new Set(['the-bridge'])) },
      prInfo: {
        read: () => Promise.resolve(ok({ headSha: 'a'.repeat(40), ciFailing: false })),
      },
      agents: createFakeAgents(MachineId.parse('mac')),
    })
    qa.watch((s) => events.push(s))
    const app = createApp({ agents: createFakeAgents(MachineId.parse('mac')), owner, log, qa })
    return { app, helper, linear, events }
  }

  it('cleans left-QA launches on list, launches and stops an item, and touches active launches on item read', async () => {
    const { app, helper, events } = setup()
    const listRes = await app.request('/api/projects/demo/qa', { headers })
    expect(listRes.status).toBe(200)
    const list = QaListResponse.parse(await listRes.json())
    expect(list.items[0]?.launch.blocked).toBeNull()
    expect(helper.cleaned).toEqual([['NCC-10']])

    // Launch NCC-42
    const launchRes = await app.request('/api/projects/demo/qa/NCC-42/launch', {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    })
    expect(launchRes.status).toBe(200)
    const launched = (await launchRes.json()) as { item: { worktree: string; launch: { url: string | null } } }
    expect(launched.item.worktree).toBe('running')
    expect(launched.item.launch.url).toMatch(new RegExp(`^https://qa-host\\${tailnetSuffix}:519\\d$`))

    // Item read touches active launch (R20) and returns launch method
    const itemRes = await app.request('/api/projects/demo/qa/NCC-42', { headers })
    expect(itemRes.status).toBe(200)
    const detail = QaItemDetailResponse.parse(await itemRes.json())
    expect(detail.method).toBe('Web app over Tailscale')
    expect(helper.touched).toContain('NCC-42')

    // Stop NCC-42
    const stopRes = await app.request('/api/projects/demo/qa/NCC-42/stop', {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    })
    expect(stopRes.status).toBe(200)
    const stopped = (await stopRes.json()) as { item: { worktree: string } }
    expect(stopped.item.worktree).toBe('stopped')

    // Stop all
    const stopAllRes = await app.request('/api/projects/demo/qa/stop', {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    })
    expect(stopAllRes.status).toBe(200)
    expect(events).toEqual(['demo', 'demo', 'demo'])
  })

  it('saves, updates, deletes drafts and posts drafts + QA answer on Submit review (R13, R14)', async () => {
    const { app, linear } = setup()
    const draft1 = '0123456789abcdef'
    const draft2 = 'fedcba9876543210'

    const put1 = await app.request(`/api/projects/demo/qa/NCC-42/drafts/${draft1}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ thread: null, anchor: 'QA header', text: 'Looks sharp!', attachments: [] }),
    })
    expect(put1.status).toBe(200)

    const put2 = await app.request(`/api/projects/demo/qa/NCC-42/drafts/${draft2}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ thread: null, anchor: null, text: 'Remove me', attachments: [] }),
    })
    expect(put2.status).toBe(200)

    const del2 = await app.request(`/api/projects/demo/qa/NCC-42/drafts/${draft2}`, {
      method: 'DELETE',
      headers,
    })
    expect(del2.status).toBe(204)

    // Detail includes only draft1
    const beforeSubmit = QaItemDetailResponse.parse(
      await (await app.request('/api/projects/demo/qa/NCC-42', { headers })).json(),
    )
    expect(beforeSubmit.drafts).toHaveLength(1)
    expect(beforeSubmit.drafts[0]?.id).toBe(draft1)

    // Submit review with Approve
    const reviewRes = await app.request('/api/projects/demo/qa/NCC-42/review', {
      method: 'POST',
      headers,
      body: JSON.stringify({ answer: 'approve' }),
    })
    expect(reviewRes.status).toBe(200)
    const review = QaReviewResponse.parse(await reviewRes.json())
    expect(review.posted).toBe(1)

    // Linear received the thread comment (with anchor) + QA answer: Approved
    expect(linear.postedComments).toHaveLength(2)
    expect(linear.postedComments[0]?.body).toBe('Screen: QA header\n\nLooks sharp!')
    expect(linear.postedComments[1]?.body).toBe('QA answer: Approved')

    // Subsequent item read shows the new thread (with parsed anchor + owner attribution), Approved status, and 0 drafts
    const afterSubmit = QaItemDetailResponse.parse(
      await (await app.request('/api/projects/demo/qa/NCC-42', { headers })).json(),
    )
    expect(afterSubmit.drafts).toHaveLength(0)
    expect(afterSubmit.item.status).toBe('approved')
    expect(afterSubmit.threads).toHaveLength(1)
    expect(afterSubmit.threads[0]?.anchor).toBe('QA header')
    expect(afterSubmit.threads[0]?.comments[0]?.author).toEqual({ kind: 'owner', name: 'You' })
    expect(afterSubmit.threads[0]?.comments[0]?.text).toBe('Looks sharp!')
  })
})
