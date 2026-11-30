// Test fixtures of the Queue (f-008 increment four): a brain with a team and
// one without, and the projects service's reads, for the service and the
// route tests. No adapter and no I/O.
import { ChatId, type ProjectDetailResponse, ProjectSlug, RepositoryId } from '@bridge/contract'
import { err, ok } from '@bridge/shared'
import type { QueueOwners } from './branchOwners.ts'
import type { BrainProjects, ProjectFault, Projects } from './projects.ts'

export const slug = ProjectSlug.parse('example-project')
const bridge = RepositoryId.parse('the-bridge')
const other = RepositoryId.parse('other-repo')
const owner = { chat: ChatId.parse('test-mac/bridge-themes'), title: 'bridge themes' }
export const queueBrain: BrainProjects = {
  list: () =>
    Promise.resolve(
      ok(
        ['example-project', 'no-team'].map((s, n) => ({
          slug: ProjectSlug.parse(s),
          name: s,
          purpose: '',
          icon: null,
          repositories: [],
          ...(n === 0 ? { linearTeam: 'NCC' } : {}),
        })),
      ),
    ),
  ideas: () => Promise.resolve(ok([])),
}
const pull = (number: number, branch: string, repository = bridge) => ({
  repository,
  number,
  title: `PR ${String(number)}`,
  url: `https://github.com/example/the-bridge/pull/${String(number)}`,
  branch,
  status: 'inReview' as const,
  updatedAt: '2026-11-28T10:00:00.000Z',
})
const detail = (s: ProjectSlug): ProjectDetailResponse => ({
  project: { slug: s, name: s, purpose: '', icon: null, pinned: false },
  repositories: [],
  queue: {
    inProgress: [
      pull(1, 'dev/ncc-2-low'),
      pull(2, 'local-thing'),
      pull(3, 'ncc-1-urgent'),
      pull(4, 'dev/ncc-9-unknown'),
      pull(5, 'dev/ncc-2-low', other),
    ],
    unread: [RepositoryId.parse('unread-repo')],
  },
})
/** The projects service's reads: the PRs above, unknown for "no-project", and the owners or their fault. */
export function queueProjects(
  owners: QueueOwners | ProjectFault = new Map([[other, new Map([['dev/ncc-2-low', owner]])]]),
  get: Projects['get'] = (s) => Promise.resolve(ok(s === 'no-project' ? 'notFound' : detail(s))),
): Pick<Projects, 'get' | 'owners'> {
  return { get, owners: () => Promise.resolve('reason' in owners ? err(owners) : ok(owners)) }
}
