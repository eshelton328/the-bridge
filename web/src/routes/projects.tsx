// /projects: the Projects page. A thin route; everything comes from pages/projects.
import { createFileRoute } from '@tanstack/react-router'
import { ProjectsPage } from '../pages/projects/ProjectsPage.tsx'
import { projectsSearch } from '../pages/projects/search.ts'

export const Route = createFileRoute('/projects')({
  validateSearch: projectsSearch,
  loaderDeps: ({ search }) => ({ state: search.state, source: search.source }),
  loader: ({ deps, abortController }) =>
    import('../pages/projects/loadProjectsState.ts').then((m) =>
      m.loadProjectsState(deps.state, deps.source, abortController.signal),
    ),
  component: ProjectsPage,
})
