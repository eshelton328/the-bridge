// /projects/<slug>: a project's page (R4). A thin route; everything comes from pages/projects.
import { createFileRoute } from '@tanstack/react-router'
import { ProjectPage } from '../pages/projects/ProjectPage.tsx'
import { projectsSearch } from '../pages/projects/search.ts'

export const Route = createFileRoute('/projects_/$slug')({
  validateSearch: projectsSearch,
  loaderDeps: ({ search }) => ({
    state: search.state,
    source: search.source,
    tab: search.tab,
    idea: search.idea,
    scope: search.scope,
    qa: search.qa,
  }),
  loader: ({ params, deps, abortController }) =>
    import('../pages/projects/loadProjectState.ts').then((m) =>
      m.loadProjectState(params.slug, deps.state, deps.source, abortController.signal, deps),
    ),
  component: ProjectPage,
})
