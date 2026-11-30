// /artifacts: the Artifacts page. A thin route; everything comes from pages/artifacts.
import { createFileRoute } from '@tanstack/react-router'
import { ArtifactsPage } from '../pages/artifacts/ArtifactsPage.tsx'
import { ArtifactsPending } from '../pages/artifacts/ArtifactsPending.tsx'
import { artifactsSearch } from '../pages/artifacts/search.ts'

export const Route = createFileRoute('/artifacts')({
  validateSearch: artifactsSearch,
  loaderDeps: ({ search }) => ({ state: search.state, source: search.source }),
  loader: ({ deps, abortController }) =>
    import('../pages/artifacts/loadArtifactsState.ts').then((m) =>
      m.loadArtifactsState(deps.state, deps.source, abortController.signal),
    ),
  component: ArtifactsPage,
  pendingComponent: ArtifactsPending,
})
