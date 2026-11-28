// The Context drift panel's groups (D01, d-135): the folder layout's, from
// `ncc check`'s findings, with its count. Pure functions only.
import type { ContextDriftGroup, ProjectDrift } from './types.ts'

/** The folder layout's group key. */
const folderKey = 'folder layout'

/** The folder layout's group of `ncc check`'s panel: its findings, or the line in place of them. */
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

/** `drift` with its findings as the folder layout's group. */
export const withGroups = (drift: ProjectDrift): ProjectDrift => ({ ...drift, groups: [folderGroup(drift)] })
