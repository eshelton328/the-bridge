// Whether a page's More drawer is open, as a small store that only the drawer
// reads (`MoreDrawerHost.tsx`, NCC-186). The tab bar's More sets it, so a tap
// renders the drawer and not the page: with the open state in the page's `ui`,
// the More tap drew the whole Settings or Toolkit page again, a 50 to 80 ms
// task on a tablet CPU slowed 4x. A state's `moreOpen` (Settings M3, Toolkit
// M4) is the store's start, and a change of it moves the store.
import { useEffect, useState } from 'react'

export type MoreOpen = {
  readonly isOpen: () => boolean
  readonly set: (open: boolean) => void
  readonly subscribe: (listener: () => void) => () => void
}

/** A store that starts `initial`. */
function moreOpenStore(initial: boolean): MoreOpen {
  let open = initial
  const listeners = new Set<() => void>()
  return {
    isOpen: () => open,
    set: (next) => {
      if (next === open) return
      open = next
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

/** The screen's store, which follows `shown`, the state's `moreOpen`, when it changes. */
export function useMoreOpen(shown: boolean): MoreOpen {
  const [store] = useState(() => moreOpenStore(shown))
  useEffect(() => {
    store.set(shown)
  }, [store, shown])
  return store
}
