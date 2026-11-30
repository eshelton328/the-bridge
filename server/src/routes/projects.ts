// /api/projects (f-008, increments one, two and four): the Projects home, a new project, a project's page,
// its pin, its idea records and their Park and Reopen (R17), its context drift, its tagged chats, its repositories and their CI numbers. A URL names a project by
// its slug and an idea by its record ID; a param the contract does not take
// is 404, as no project or idea has it. A fault logs its errno code only,
// never a title, a record's text or a path.
import {
  DriftResponse,
  IdeaDetailResponse,
  IdeaId,
  IdeaStateRequest,
  IdeaStateResponse,
  IdeasResponse,
  MakeFeatureRequest,
  MakeFeatureResponse,
  PinProjectRequest,
  PinProjectResponse,
  ProjectChatsResponse,
  ProjectDetailResponse,
  ProjectDetailsRequest,
  ProjectDetailsResponse,
  ProjectSlug,
  ProjectsResponse,
  RepositoriesResponse,
  RepositoryCiResponse,
  RepositoryDriftResponse,
  RepositoryId,
  RunDriftRequest,
  SlugQuery,
  SlugResponse,
} from '@bridge/contract'
import { type Context, Hono } from 'hono'
import { type AppEnv, agentErrorJson, errorJson, internalMessage } from '../errors.ts'
import type { Logger } from '../logger.ts'
import type { BrainWriteFault } from '../services/brainWrites.ts'
import type { IdeaStateFault, ProjectFault, Projects } from '../services/projects.ts'
import { jsonBody, jsonLimit, jsonOnly, queryOf, smallJson } from './jsonBody.ts'

/** A name and a purpose of the most characters the contract takes, at 6 bytes each in JSON, and the icon. */
const maxDetailsBytes = 8192

export function projectsRoutes(projects: Projects, log: Logger) {
  const failed = (c: Context<AppEnv>, error: { readonly code: string }) => {
    log.error('projects read failed', { requestId: c.get('requestId'), code: error.code })
    return errorJson(c, 'internal', { message: internalMessage })
  }
  const noProject = (c: Context<AppEnv>) =>
    errorJson(c, 'not-found', { path: c.req.path, message: 'no project has this name' })
  const noIdea = (c: Context<AppEnv>) =>
    errorJson(c, 'not-found', { path: c.req.path, message: 'the project has no idea with this ID' })
  const noRepository = (c: Context<AppEnv>) =>
    errorJson(c, 'not-found', { path: c.req.path, message: 'no project has a repository with this name' })
  const slugOf = (c: Context<AppEnv>) => ProjectSlug.safeParse(c.req.param('slug'))
  const repositoryOf = (c: Context<AppEnv>) => RepositoryId.safeParse(c.req.param('repo'))
  // A write fault gives its code only, never the record's title or path.
  const writeFailed = (c: Context<AppEnv>, error: ProjectFault | BrainWriteFault | IdeaStateFault) => {
    if (error.reason === 'busy') return errorJson(c, 'brain-busy', { message: 'another git command runs in the brain' })
    log.error('project write failed', { requestId: c.get('requestId'), code: error.code })
    return errorJson(c, 'internal', { message: internalMessage })
  }

  return new Hono<AppEnv>()
    .get('/', async (c) => {
      const listed = await projects.list()
      if (!listed.ok) return failed(c, listed.error)
      return c.json(ProjectsResponse.parse(listed.value), 200)
    })
    .get('/-/slug', queryOf(SlugQuery), async (c) => {
      // "-" is not a ProjectSlug, so this path never names a project.
      const slug = await projects.slug(c.req.valid('query').name)
      if (!slug.ok) return writeFailed(c, slug.error)
      return c.json(SlugResponse.parse(slug.value), 200)
    })
    .post('/', jsonLimit(maxDetailsBytes), jsonOnly, jsonBody(ProjectDetailsRequest), async (c) => {
      const made = await projects.create(c.req.valid('json'))
      if (!made.ok) return writeFailed(c, made.error)
      if (made.value === 'noSlug')
        return errorJson(c, 'invalid-input', { message: 'the name gives no folder name', issues: ['name: no_slug'] })
      if (made.value === 'taken')
        return errorJson(c, 'project-not-ready', { state: 'slugTaken', message: 'a project folder has this name' })
      return c.json(ProjectDetailsResponse.parse({ project: made.value }), 201)
    })
    .get('/:slug', async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const found = await projects.get(slug.data)
      if (!found.ok) return failed(c, found.error)
      if (found.value === 'notFound') return noProject(c)
      return c.json(ProjectDetailResponse.parse(found.value), 200)
    })
    .patch('/:slug', jsonLimit(maxDetailsBytes), jsonOnly, jsonBody(ProjectDetailsRequest), async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const updated = await projects.update(slug.data, c.req.valid('json'))
      if (!updated.ok) return writeFailed(c, updated.error)
      if (updated.value === 'notFound') return noProject(c)
      return c.json(ProjectDetailsResponse.parse({ project: updated.value }), 200)
    })
    .put('/:slug/pin', smallJson, jsonOnly, jsonBody(PinProjectRequest), async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const pinned = await projects.pin(slug.data, c.req.valid('json').pinned)
      if (!pinned.ok) return failed(c, pinned.error)
      if (pinned.value === 'notFound') return noProject(c)
      return c.json(PinProjectResponse.parse({ project: pinned.value }), 200)
    })
    .get('/:slug/chats', async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const chats = await projects.chats(slug.data)
      // herdr's fault is 503 or 502, as on the workspaces routes; a fault of the brain is 500.
      if (!chats.ok) return chats.error.reason === 'failed' ? failed(c, chats.error) : agentErrorJson(c, chats.error)
      if (chats.value === 'notFound') return noProject(c)
      return c.json(ProjectChatsResponse.parse(chats.value), 200)
    })
    .get('/:slug/ideas', async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const ideas = await projects.ideas(slug.data)
      if (!ideas.ok) return failed(c, ideas.error)
      if (ideas.value === 'notFound') return noProject(c)
      return c.json(IdeasResponse.parse(ideas.value), 200)
    })
    .get('/:slug/ideas/:id', async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const id = IdeaId.safeParse(c.req.param('id'))
      if (!id.success) return noIdea(c)
      const idea = await projects.idea(slug.data, id.data)
      if (!idea.ok) return failed(c, idea.error)
      if (idea.value === 'notFound') return noIdea(c)
      return c.json(IdeaDetailResponse.parse(idea.value), 200)
    })
    .put('/:slug/ideas/:id/state', smallJson, jsonOnly, jsonBody(IdeaStateRequest), async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const id = IdeaId.safeParse(c.req.param('id'))
      if (!id.success) return noIdea(c)
      const set = await projects.setIdeaState(slug.data, id.data, c.req.valid('json').state)
      if (!set.ok) return writeFailed(c, set.error)
      if (set.value === 'notFound') return noIdea(c)
      if (set.value === 'notParked')
        return errorJson(c, 'project-not-ready', { state: 'notParked', message: 'the idea is not Parked' })
      return c.json(IdeaStateResponse.parse(set.value), 200)
    })
    .post('/:slug/ideas/:id/feature', smallJson, jsonOnly, jsonBody(MakeFeatureRequest), async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const id = IdeaId.safeParse(c.req.param('id'))
      if (!id.success) return noIdea(c)
      const made = await projects.makeFeature(slug.data, id.data)
      if (!made.ok) return writeFailed(c, made.error)
      if (made.value === 'notFound') return noIdea(c)
      if (made.value === 'noFeatures')
        return errorJson(c, 'project-not-ready', {
          state: 'noFeatures',
          message: 'the project has no product/features/ folder',
        })
      if (made.value === 'hasFeature')
        return errorJson(c, 'project-not-ready', {
          state: 'hasFeature',
          message: 'the idea already links a feature',
        })
      return c.json(MakeFeatureResponse.parse(made.value), 201)
    })
    .get('/:slug/repositories', async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const sections = await projects.repositories(slug.data)
      if (!sections.ok) return failed(c, sections.error)
      if (sections.value === 'notFound') return noProject(c)
      return c.json(RepositoriesResponse.parse(sections.value), 200)
    })
    .get('/:slug/repositories/:repo/ci', async (c) => {
      const slug = slugOf(c)
      const repo = RepositoryId.safeParse(c.req.param('repo'))
      if (!slug.success || !repo.success) return noRepository(c)
      const read = await projects.ci(slug.data, repo.data)
      if (!read.ok) return failed(c, read.error)
      if (read.value === 'notFound') return noRepository(c)
      return c.json(RepositoryCiResponse.parse(read.value), 200)
    })
    .get('/:slug/drift', async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const drift = await projects.drift(slug.data)
      if (!drift.ok) return failed(c, drift.error)
      if (drift.value === 'notFound') return noProject(c)
      return c.json(DriftResponse.parse(drift.value), 200)
    })
    .post('/:slug/drift', smallJson, jsonOnly, jsonBody(RunDriftRequest), async (c) => {
      const slug = slugOf(c)
      if (!slug.success) return noProject(c)
      const run = await projects.runDrift(slug.data)
      if (!run.ok) return failed(c, run.error)
      if (run.value === 'notFound') return noProject(c)
      // A check that did not run is a `failed` run the page shows; its code goes to the log only.
      if (run.value.code !== null)
        log.warn('drift check failed', { requestId: c.get('requestId'), code: run.value.code })
      return c.json(DriftResponse.parse(run.value.drift), 200)
    })
    .get('/:slug/repositories/:repo/drift', async (c) => {
      const slug = slugOf(c)
      const repository = repositoryOf(c)
      if (!slug.success || !repository.success) return noRepository(c)
      const drift = await projects.repositoryDrift(slug.data, repository.data)
      if (!drift.ok) return failed(c, drift.error)
      if (drift.value === 'notFound') return noRepository(c)
      return c.json(RepositoryDriftResponse.parse(drift.value), 200)
    })
    .post('/:slug/repositories/:repo/drift', smallJson, jsonOnly, jsonBody(RunDriftRequest), async (c) => {
      const slug = slugOf(c)
      const repository = repositoryOf(c)
      if (!slug.success || !repository.success) return noRepository(c)
      const run = await projects.runRepositoryDrift(slug.data, repository.data)
      if (!run.ok) return failed(c, run.error)
      if (run.value === 'notFound') return noRepository(c)
      // A sync or a check that failed is a `failed` run the page shows; its code goes to the log only.
      if (run.value.code !== null)
        log.warn('drift check failed', { requestId: c.get('requestId'), code: run.value.code })
      return c.json(RepositoryDriftResponse.parse(run.value.drift), 200)
    })
}
