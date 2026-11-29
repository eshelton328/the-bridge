// The port of the brain's System facts (NCC-210): `projects/<slug>/facts/system.json`, the parts of the System
// diagram that no repository shows, the machine's name and their arrows. It only reads, and only when a run asks.
import type { ProjectSlug, SystemFacts } from '@bridge/contract'
import type { Result } from '@bridge/shared'
import type { ProjectFault } from './projects.ts'

/** A project's System facts: null when it has no facts file; a file the schema refuses is `bad-facts`. */
export type SystemFactsSource = { read(slug: ProjectSlug): Promise<Result<SystemFacts | null, ProjectFault>> }
