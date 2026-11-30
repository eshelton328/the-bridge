// /toolkit: the Toolkit page. A thin route; everything comes from pages/toolkit.
import { createFileRoute } from '@tanstack/react-router'
import { ToolkitPage } from '../pages/toolkit/ToolkitPage.tsx'
import { ToolkitPending } from '../pages/toolkit/ToolkitPending.tsx'
import { toolkitSearch } from '../pages/toolkit/search.ts'

export const Route = createFileRoute('/toolkit')({
  validateSearch: toolkitSearch,
  loaderDeps: ({ search }) => ({ state: search.state, source: search.source }),
  loader: ({ deps }) =>
    import('../pages/toolkit/loadToolkitState.ts').then((m) => m.loadToolkitState(deps.state, deps.source)),
  component: ToolkitPage,
  pendingComponent: ToolkitPending,
})
