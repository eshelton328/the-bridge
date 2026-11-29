// The System diagram (f-008 increment two, A2, NCC-210): a container view of the
// project, joined from each repository's component model and the brain's
// `facts/system.json`. A repository's Web app or Server package is a container
// ("the-bridge web"); a repository with neither is one package part; the outer
// systems its packages call come with them, the network ones (a service) outside
// the machine. The facts add the parts no repository shows (the device, the
// proxy), the machine's name and the arrows that join them. An arrow that names
// no part makes the run fail (`bad-facts`), so a stale facts file never gives a
// silent diagram.
import type { ArchitectureArrow, ArchitectureModel, ArchitecturePart, SystemFacts } from '@bridge/contract'
import { err, ok, type Result } from '@bridge/shared'
import type { ProjectFault } from './projects.ts'

/** One repository's component model, as its scope's run reads it from its snapshot. */
export type RepositoryModel = { readonly id: string; readonly model: ArchitectureModel }

const machine = 'm0'

/** The package index of a component part ("p2" or "p2.routes"), or null for a part outside the repository. */
const packageOf = (id: string) => /^p(\d+)(?:\.|$)/.exec(id)?.[1] ?? null

/** A repository's containers: each Web app or Server package, with its folder, type line and component part IDs. */
function containersOf({ id, model }: RepositoryModel) {
  const groups = new Map<string, ArchitecturePart[]>()
  for (const p of model.parts) {
    const at = packageOf(p.id)
    if (at !== null) groups.set(at, [...(groups.get(at) ?? []), p])
  }
  return [...groups.values()].flatMap((parts) => {
    const first = parts[0]
    if (first === undefined) return []
    const layered = parts.length > 1 || first.id.includes('.')
    const folder = first.name.split('/')[0] ?? first.name
    const names = first.typeLine.split(' · ')[1]
    const line = layered ? (names === undefined ? 'Server' : `Server · ${names}`) : first.typeLine
    if (!layered && first.shape !== 'webApp' && !first.typeLine.startsWith('Server')) return []
    const part: ArchitecturePart = {
      id: `${id}/${folder}`,
      name: `${id} ${folder}`,
      shape: first.shape === 'webApp' ? 'webApp' : 'service',
      ours: true,
      typeLine: line,
      boundary: machine,
      where: `${id} · ${folder}/`,
    }
    return [{ part, ids: new Set(parts.map((p) => p.id)) }]
  })
}

/** The System container view, or `bad-facts` when an arrow or a note of the facts names no part. */
export function systemModelOf(
  repositories: readonly RepositoryModel[],
  facts: SystemFacts | null,
  machineId: string,
): Result<ArchitectureModel, ProjectFault> {
  const parts = new Map<string, ArchitecturePart>()
  const arrows = new Map<string, ArchitectureArrow>()
  const note = (p: ArchitecturePart) => facts?.notes[p.id] ?? p.where ?? p.typeLine
  const add = (p: ArchitecturePart) => {
    if (!parts.has(p.id)) parts.set(p.id, { ...p, where: note(p) })
  }
  const arrow = (a: ArchitectureArrow) => {
    if (a.from !== a.to && !arrows.has(`${a.from} ${a.to}`)) arrows.set(`${a.from} ${a.to}`, a)
  }
  for (const repo of repositories) {
    const containers = containersOf(repo)
    if (containers.length === 0) {
      add({ id: `repo.${repo.id}`, name: repo.id, shape: 'package', ours: true, typeLine: 'npm package' })
      continue
    }
    const owner = (id: string) => containers.find((c) => c.ids.has(id))?.part.id
    for (const c of containers) add(c.part)
    for (const a of repo.model.arrows) {
      const from = owner(a.from)
      if (from === undefined) continue
      const inside = owner(a.to)
      const outer = repo.model.parts.find((p) => p.id === a.to && packageOf(p.id) === null)
      if (inside !== undefined) arrow({ ...a, from, to: inside })
      else if (outer !== undefined) {
        add({ ...outer, ...(outer.shape === 'service' || outer.id.startsWith('repo.') ? {} : { boundary: machine }) })
        arrow({ ...a, from })
      }
    }
  }
  for (const f of facts?.parts ?? [])
    add({
      id: `fact.${f.id}`,
      name: f.name,
      shape: f.kind,
      ours: false,
      typeLine: f.line,
      where: f.where,
      ...(f.inside ? { boundary: machine } : {}),
    })
  const idOf = (name: string) => (facts?.parts.some((f) => f.id === name) ? `fact.${name}` : name)
  for (const a of facts?.arrows ?? []) {
    const [from, to] = [idOf(a.from), idOf(a.to)]
    if (!parts.has(from) || !parts.has(to)) return err({ reason: 'failed', code: 'bad-facts' })
    arrow({ ...a, from, to })
  }
  // A note of a part the diagram does not have is a stale facts file too.
  if (Object.keys(facts?.notes ?? {}).some((id) => !parts.has(id))) return err({ reason: 'failed', code: 'bad-facts' })
  const list = [...parts.values()]
  if (list.length === 0) return err({ reason: 'failed', code: 'no-parts' })
  const label = facts === null ? machineId : `${facts.machine} (${machineId})`
  return ok({
    view: 'container',
    parts: list,
    boundaries: list.some((p) => p.boundary === machine) ? [{ id: machine, label, kind: 'machine' }] : [],
    arrows: [...arrows.values()],
    stack: [],
  })
}
