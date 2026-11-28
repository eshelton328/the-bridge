// The More drawer that reads its open state from a `MoreOpen` store
// (`moreOpen.ts`, NCC-186), so opening or closing it renders this part only.
import { useSyncExternalStore } from 'react'
import { MoreDrawer, type MoreDrawerProps } from './MoreDrawer.tsx'
import type { MoreOpen } from './moreOpen.ts'

export type MoreDrawerHostProps = Omit<MoreDrawerProps, 'open' | 'onOpenChange'> & {
  open: MoreOpen
  /** Called after the store changes, for a page that must also keep the open state (ToolkitPending). */
  onOpenChange?: ((open: boolean) => void) | undefined
}

export function MoreDrawerHost({ open, onOpenChange, ...props }: MoreDrawerHostProps) {
  const shown = useSyncExternalStore(open.subscribe, open.isOpen)
  return (
    <MoreDrawer
      {...props}
      open={shown}
      onOpenChange={(next) => {
        open.set(next)
        onOpenChange?.(next)
      }}
    />
  )
}
