// /inbox: the Inbox page. A thin route: search params, the loader and the
// page entry all come from pages/inbox.
import { createFileRoute } from '@tanstack/react-router'
import { InboxPage } from '../pages/inbox/InboxPage.tsx'
import { InboxPending } from '../pages/inbox/InboxPending.tsx'
import { inboxSearch } from '../pages/inbox/search.ts'

export const Route = createFileRoute('/inbox')({
  validateSearch: inboxSearch,
  loaderDeps: ({ search }) => ({ state: search.state, source: search.source }),
  loader: ({ deps, abortController }) =>
    import('../pages/inbox/loadInboxState.ts').then((m) =>
      m.loadInboxState(deps.state, deps.source, abortController.signal),
    ),
  component: InboxPage,
  pendingComponent: InboxPending,
})
