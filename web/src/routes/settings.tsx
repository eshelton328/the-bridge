// /settings: the Settings page. A thin route; everything comes from pages/settings.
import { createFileRoute } from '@tanstack/react-router'
import { SettingsPage } from '../pages/settings/SettingsPage.tsx'
import { settingsSearch } from '../pages/settings/search.ts'

export const Route = createFileRoute('/settings')({
  validateSearch: settingsSearch,
  loaderDeps: ({ search }) => ({ state: search.state, source: search.source }),
  loader: ({ deps }) =>
    import('../pages/settings/loadSettingsState.ts').then((m) => m.loadSettingsState(deps.state, deps.source)),
  component: SettingsPage,
})
