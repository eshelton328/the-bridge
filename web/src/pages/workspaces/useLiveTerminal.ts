// Live terminal hook for WorkspacesPage: lazily loads liveTerminal.ts when live
// and caches one TerminalSource per server shell ID so pane renders stay stable.
import { useCallback, useEffect, useState } from 'react'
import type * as LiveTerminal from './liveTerminal.ts'
import type { TerminalSource } from './liveTerminal.ts'

const sourcesOf = new WeakMap<typeof LiveTerminal, Map<string, TerminalSource>>()

export function useLiveTerminal(on: boolean): (liveTerminal: string | undefined) => TerminalSource | undefined {
  const [live, setLive] = useState<typeof LiveTerminal>()
  useEffect(() => {
    if (!on) return
    let gone = false
    void import('./liveTerminal.ts').then((loaded) => {
      if (!gone) setLive(loaded)
    })
    return () => {
      gone = true
    }
  }, [on])
  const shown = on ? live : undefined
  return useCallback(
    (liveTerminal: string | undefined): TerminalSource | undefined => {
      if (shown === undefined || liveTerminal === undefined) return undefined
      const sources = sourcesOf.get(shown) ?? new Map<string, TerminalSource>()
      sourcesOf.set(shown, sources)
      const known = sources.get(liveTerminal)
      if (known !== undefined) return known
      const source = shown.terminalSourceOf(liveTerminal)
      sources.set(liveTerminal, source)
      return source
    },
    [shown],
  )
}
