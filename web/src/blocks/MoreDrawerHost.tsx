// The More drawer that reads its open state from a `MoreOpen` store
// (`moreOpen.ts`, NCC-186), so opening or closing it renders this part only.
import { useSyncExternalStore } from 'react'
import { MoreDrawer, type MoreDrawerProps } from './MoreDrawer.tsx'
import type { MoreOpen } from './moreOpen.ts'

export type MoreDrawerHostProps = Omit<MoreDrawerProps, 'open' | 'onOpenChange'> & { open: MoreOpen }

export function MoreDrawerHost({ open, ...props }: MoreDrawerHostProps) {
  const shown = useSyncExternalStore(open.subscribe, open.isOpen)
  return <MoreDrawer {...props} open={shown} onOpenChange={open.set} />
}
