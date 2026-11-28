// The Toolkit page's connected entry: the only component of the page that
// reads the router. It keeps what the owner changes in the shown state's view
// (the view, the kind chip, the search, the groups he closed, the open item)
// until another state loads, and passes everything to the props-only screen.
// The open item's copy button writes its path to the clipboard here.
import { getRouteApi } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { report } from '../../errors/reporter.ts'
import { copyText } from '../../lib/copyText.ts'
import { useInboxBadge } from '../../lib/inboxFeed.ts'
import { ToolkitScreen } from './screens/ToolkitScreen.tsx'
import type { ToolkitUi } from './types.ts'
import { navRoute } from '../../lib/navRoutes.ts'
import { useVisibleNavPages } from '../../state/settingsStore.ts'
import { useToolkitActions, useToolkitPendingUi } from './toolkitStore.ts'
import { readsLiveServer } from '../../lib/dataSource.ts'

const route = getRouteApi('/toolkit')

const reportCopy = (error: unknown) => {
  report(error, 'handler')
}

type Changed = { of: ToolkitUi; ui: Partial<ToolkitUi> }

export function ToolkitPage() {
  const state = route.useLoaderData()
  const search = route.useSearch()
  // The Toolkit has no live source yet, but its home (no ?state=, no ?source=) is the owner's app in development, so
  // its Inbox badge is the app's live count; a state or a source keeps the state's number (lib/inboxFeed.ts).
  const railBadge = useInboxBadge(
    state.data.railBadge,
    readsLiveServer() && search.state === undefined && search.source === undefined,
  )
  const navPages = useVisibleNavPages()
  const navigate = route.useNavigate()
  // The home starts from what the owner changed while the route loaded (ToolkitPending, R58), taken once.
  const pendingUi = useToolkitPendingUi()
  const { clearPending } = useToolkitActions()
  const home = search.state === undefined
  const [changed, setChanged] = useState<Changed>(() => ({ of: state.ui, ui: home ? pendingUi : {} }))
  useEffect(() => {
    clearPending()
  }, [clearPending])
  const own = changed.of === state.ui ? changed.ui : {}
  return (
    <ToolkitScreen
      // Another state starts a new screen, so the More drawer starts from that state's `moreOpen` (NCC-186).
      key={search.state ?? ''}
      // The app always shows the Settings gear and the drawer's Settings row (d-119); a Figma state's story does not.
      settingsEntry
      navPages={navPages}
      data={{ ...state.data, railBadge }}
      ui={{ ...state.ui, ...own }}
      viewport="desktop"
      onNavigate={(page) => {
        // Only the pages that have a route go somewhere; the others wait for theirs.
        const to = navRoute(page)
        if (to !== undefined) void navigate({ to })
      }}
      onUiChange={(change) => {
        setChanged({ of: state.ui, ui: { ...own, ...change } })
      }}
      onCopyPath={(path) => {
        // The badge's copy button shows no result; a page without clipboard access (an insecure origin) copies
        // nothing, and a fault is reported.
        void copyText(path, { report: reportCopy })
      }}
      onCopyText={(text) => {
        // An answer's Copy in the item's discussion (D5).
        void copyText(text, { report: reportCopy })
      }}
    />
  )
}
