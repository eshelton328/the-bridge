// The Context drift panel's groups (D01, d-135): one for each GitHub repository, from its `agents-md` check, and
// the folder layout's, from `ncc check`. A repository loads until its read answers. Pure functions only.
import type { AgentsMdKind, RepositoryDriftRun } from '@bridge/contract'
import type { ContextDriftGroup, ProjectDrift } from './types.ts'

/** Each kind as the panel says it ("13 too long"). */
const kindWords: Record<AgentsMdKind, string> = {
  missing: 'missing',
  shim: 'bad shims',
  stray: 'not needed',
  unlinked: 'not linked',
  'dead-link': 'broken links',
  'old-pointer': 'old links',
  'over-budget': 'too long',
  stub: 'stubs',
  exempt: 'exempt',
}

/** The scope line of a panel with groups. */
const groupedScope = 'AGENTS.md length, links and folder layout.'

/** The folder layout's group key; a repository's is its ID. */
export const folderKey = 'folder layout'

/** Repository `repo`'s group while its read runs. */
const loadingGroup = (repo: string): ContextDriftGroup => ({
  key: repo,
  title: repo,
  meta: '',
  count: 0,
  findings: [],
  loading: true,
})

/** Repository `repo`'s group of its last check (null before the first), or of `notRead`, the line of a miss. */
export function repositoryGroup(repo: string, last: RepositoryDriftRun | null, notRead?: string): ContextDriftGroup {
  const group = { key: repo, title: repo, count: 0, findings: [] }
  if (notRead !== undefined) return { ...group, meta: notRead }
  if (last === null) return { ...group, meta: 'Not checked yet' }
  if (last.result === 'clean') return { ...group, meta: 'No drift found' }
  if (last.result === 'failed') return { ...group, meta: 'The check did not run' }
  const counts = new Map<AgentsMdKind, number>()
  for (const f of last.findings) counts.set(f.kind, (counts.get(f.kind) ?? 0) + 1)
  // Each "count kind" keeps its words together, and a line breaks only before a "·" (M01).
  const meta = [...counts]
    .map(([kind, n]) => `${String(n)} ${kindWords[kind]}`.replaceAll(' ', '\u00a0'))
    .join(' ·\u00a0')
  const findings = last.findings.map((f) =>
    [kindWords[f.kind], ' · ', f.path, f.detail === null ? '' : ` ${f.detail}`].join(''),
  )
  const more = last.total - last.findings.length
  const listed = more > 0 ? [...findings, `${String(more)} more not listed`] : findings
  return { ...group, meta, count: last.total, findings: listed }
}

/** The folder layout's group of `ncc check`'s panel: its findings, or its line in place of them. */
function folderGroup(drift: ProjectDrift): ContextDriftGroup {
  const { findings } = drift
  const meta =
    findings.length === 1
      ? (findings[0] ?? '')
      : findings.length > 1
        ? `${String(findings.length)} problems`
        : (drift.empty ?? '')
  return { key: folderKey, title: 'Folder layout', meta, count: findings.length, findings }
}

/** `drift` with a group for each of `repos` (`read` gives a read one, else it loads) and the folder layout's. */
export function withGroups(
  drift: ProjectDrift,
  repos: readonly string[],
  read: ReadonlyMap<string, ContextDriftGroup> = new Map(),
): ProjectDrift {
  const groups = [...repos.map((r) => read.get(r) ?? loadingGroup(r)), folderGroup(drift)]
  return repos.length === 0 ? { ...drift, groups } : { ...drift, scope: groupedScope, groups }
}
