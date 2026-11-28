// The contract suite of the Linear port (f-008 increment three): the fake and
// the GraphQL adapter (with a stub fetch) both run it.
import { describe, expect, it } from 'vitest'
import type { FakeQueue } from './fakeLinear.ts'
import type { LinearIssue, LinearIssues } from '../services/qa.ts'

const issue = (key: string, labels: string[], state = 'QA', replies: LinearIssue['comments'] = []): LinearIssue => ({
  key,
  title: `Work of ${key}`,
  url: `https://linear.app/example/issue/${key.toLowerCase()}`,
  state,
  labels,
  comments: [
    { id: `${key}-c`, body: 'QA check\nPR: 1', createdAt: '2026-11-27T10:00:00.000Z', parentId: null },
    ...replies,
  ],
})

/** The teams the suite gives `make`: a port must answer as if Linear held these. */
export const contractTeams: Readonly<Record<string, readonly LinearIssue[]>> = {
  NCC: [
    issue('NCC-1', ['Branch']),
    issue('NCC-2', ['Main', 'change'], 'Done', [
      { id: 'NCC-2-r', body: 'A reply', createdAt: '2026-11-27T11:00:00.000Z', parentId: 'NCC-2-c' },
    ]),
    issue('NCC-3', ['flake']),
  ],
  OTH: [issue('OTH-1', ['Branch'])],
}

/** The Queue reads the suite gives `make`: NCC-2 is in no project, NCC-7 and NCC-8 wait in one of 3 open issues. */
export const contractQueues: Readonly<Record<string, FakeQueue>> = {
  NCC: {
    priorities: { 'NCC-1': { issue: 2, project: 1 }, 'NCC-2': { issue: 4, project: 0 } },
    projects: [
      {
        id: 'project-1',
        name: 'Projects app',
        status: 'In Progress',
        priority: 2,
        openIssues: 3,
        issues: [
          { key: 'NCC-7', title: 'Work of NCC-7', state: 'Todo', priority: 1 },
          { key: 'NCC-8', title: 'Work of NCC-8', state: 'Backlog', priority: 0 },
        ],
      },
    ],
  },
}

export function linearPortContract(make: () => LinearIssues) {
  describe('the Linear port contract', () => {
    it('gives the issues of the team with one of the labels, with their comments and the parent of each reply, in any state', async () => {
      const read = await make().qaIssues('NCC', ['Branch', 'Main'])
      expect(read.ok && read.value.map((i) => i.key).sort()).toEqual(['NCC-1', 'NCC-2'])
      expect(read.ok && read.value.find((i) => i.key === 'NCC-2')).toEqual(contractTeams.NCC?.[1])
    })
    it('gives none for a team with no such issue', async () => {
      expect(await make().qaIssues('NONE', ['Branch'])).toEqual({ ok: true, value: [] })
    })
    it("gives the priorities of the team's keys asked for that Linear has, and its open projects (R9 to R11)", async () => {
      const read = await make().queue('NCC', ['NCC-1', 'NCC-2', 'NCC-9', 'OTH-1'])
      expect(read.ok && [...read.value.priorities]).toEqual([
        ['NCC-1', { issue: 2, project: 1 }],
        ['NCC-2', { issue: 4, project: 0 }],
      ])
      expect(read.ok && read.value.projects).toEqual(contractQueues.NCC?.projects)
      expect(await make().queue('NONE', [])).toEqual({ ok: true, value: { priorities: new Map(), projects: [] } })
    })
  })
}
