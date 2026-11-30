// The Inbox URL search params, validated (rule 3: the URL is outside
// input). `state` picks a Figma state in development; `filter` is the
// selected filter chip.
import { InboxItemId } from '@bridge/shared'
import { z } from 'zod'
import { dataSourceParam, stateParam } from '../../lib/dataSource.ts'

export const inboxSearch = z.object({
  state: stateParam,
  /** The data source in development (lib/dataSource.ts); the home reads live when not set. */
  source: dataSourceParam,
  filter: z.string().optional(),
  /** An item to open, as a press on a project's Overview Inbox row asks (NCC-208); the page drops it once open. */
  item: InboxItemId.optional(),
})
