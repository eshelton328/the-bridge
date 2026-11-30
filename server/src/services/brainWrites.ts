// The brain's writes of the Projects app (f-008, increment four). Each write goes only into the files that the spec
// names, follows no symlink, and is committed by path with only those paths; one write runs at a time. A name or a
// purpose goes only to the project-setup helper, never into a commit message, a log or an ErrorBody.
import { type FeatureId, type IdeaId, type IdeaStateRequest, type ProjectIcon, ProjectSlug } from '@bridge/contract'
import { err, type Result } from '@bridge/shared'

/** `busy`: another git command runs in the brain, or its index is locked; the caller tries again. */
export type BrainWriteFault = { readonly reason: 'busy' } | { readonly reason: 'failed'; readonly code: string }

export type NewProject = {
  readonly slug: ProjectSlug
  readonly name: string
  /** The description; empty when the owner gave none. */
  readonly purpose: string
  readonly icon: ProjectIcon | null
}

export type MakeFeatureWrite =
  | { readonly ok: 'created'; readonly feature: FeatureId }
  | 'notFound'
  | 'noFeatures'
  | 'hasFeature'

export type BrainWrites = {
  /** True when the brain or the chat root has an entry of this name in its `projects` folder. */
  taken(slug: ProjectSlug): Promise<Result<boolean, BrainWriteFault>>
  /**
   * Makes the brain home with the helper's `init` and the chat-root folder `projects/<slug>/` with its `CLAUDE.md`,
   * then commits the brain paths; `taken` when either folder is there, with nothing written.
   */
  createProject(project: NewProject): Promise<Result<'created' | 'taken', BrainWriteFault>>
  /**
   * Edit details (R8): updates `name`, `purpose` and `icon` in the project's `project.yaml` and commits only that file;
   * `notFound` when the project folder or `project.yaml` does not exist.
   */
  updateProject(project: NewProject): Promise<Result<'updated' | 'notFound', BrainWriteFault>>
  /**
   * Park or Reopen (R17): sets the `state` and `updated` front-matter lines of the project's idea record with this ID
   * and commits only that file. `same` when the record has the state already (no write), `notParked` for a Reopen
   * of an idea that is not Parked, `notFound` when the project or the ID is not there. Two records with the ID, or a
   * front matter it cannot edit, is the fault `EBADDATA`, with nothing written.
   */
  setIdeaState(change: IdeaStateChange): Promise<Result<IdeaStateWrite, BrainWriteFault>>
  /**
   * Make a feature (R15, R16): writes `product/features/f-NNN-<slug>.md`, updates the indexes (`product/features/README.md`,
   * `product/prd.md`), sets the idea to `in-design` linking the new feature, and commits only those paths.
   */
  makeFeature(input: {
    readonly slug: ProjectSlug
    readonly id: IdeaId
    readonly at: string
  }): Promise<Result<MakeFeatureWrite, BrainWriteFault>>
}

type IdeaStateChange = {
  readonly slug: ProjectSlug
  readonly id: IdeaId
  readonly state: IdeaStateRequest['state']
  /** The new `updated` time, ISO 8601 to the second. */
  readonly at: string
}

type IdeaStateWrite = 'set' | 'same' | 'notParked' | 'notFound'

/** The text of `project_shim` in the brain's `toolkit/layout/ncc`, which `ncc check` asks for in each project folder. */
export const projectShim = (slug: ProjectSlug) => `@../../engine/projects/${slug}/AGENTS.md\n`

/**
 * The folder name for a project name (R3): lower case, each run of other characters than a to z and 0 to 9 made one
 * hyphen, and no hyphen at the start or the end; null when that is not a `ProjectSlug`.
 */
export function slugOf(name: string): ProjectSlug | null {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const parsed = ProjectSlug.safeParse(slug)
  return parsed.success ? parsed.data : null
}

/** A read-only BrainWrites port for QA launches (`BRIDGE_BRAIN_READ_ONLY=1`, NCC-202): every write fails `EROFS`. */
export const readOnlyBrainWrites: BrainWrites = {
  taken: () => Promise.resolve(err({ reason: 'failed', code: 'EROFS' })),
  createProject: () => Promise.resolve(err({ reason: 'failed', code: 'EROFS' })),
  updateProject: () => Promise.resolve(err({ reason: 'failed', code: 'EROFS' })),
  setIdeaState: () => Promise.resolve(err({ reason: 'failed', code: 'EROFS' })),
  makeFeature: () => Promise.resolve(err({ reason: 'failed', code: 'EROFS' })),
}
