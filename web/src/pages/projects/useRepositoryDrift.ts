// The Context drift panel's repository groups (D01, d-135): the loader gives
// each GitHub repository a loading group, so the page paints at once; this
// hook then reads each one's last check and puts each group in place as its
// answer comes. A new loaded panel (a loader run) reads them again.
import { useEffect, useState } from 'react'
import type { ContextDriftGroup, ProjectDrift } from './types.ts'

type Read = { readonly of: ProjectDrift; readonly groups: ReadonlyMap<string, ContextDriftGroup> }

/** `drift` with each loading group of project `slug` replaced by its read, once the read answers. */
export function useRepositoryDrift(
  slug: string | undefined,
  drift: ProjectDrift | undefined,
): ProjectDrift | undefined {
  const [read, setRead] = useState<Read | undefined>(undefined)
  useEffect(() => {
    const loading = drift?.groups?.filter((g) => g.loading === true) ?? []
    if (slug === undefined || drift === undefined || loading.length === 0) return
    const reading = new AbortController()
    const put = (group: ContextDriftGroup) => {
      if (reading.signal.aborted) return
      setRead((before) => {
        const groups = new Map(before?.of === drift ? before.groups : [])
        groups.set(group.key, group)
        return { of: drift, groups }
      })
    }
    void import('./liveProjects.ts').then((live) =>
      Promise.all(
        loading.map((g) =>
          live.readDriftGroup(slug, g.key, reading.signal).then(put, (thrown: unknown) => {
            // The page left or loaded again: the old read's abort is no miss.
            if (!reading.signal.aborted) throw thrown
          }),
        ),
      ),
    )
    return () => {
      reading.abort()
    }
  }, [slug, drift])
  if (drift?.groups === undefined || read?.of !== drift) return drift
  return { ...drift, groups: drift.groups.map((g) => read.groups.get(g.key) ?? g) }
}
