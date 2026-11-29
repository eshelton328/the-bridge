// The Context drift panel's groups (D01, T01, T01b, M01; d-135): a row for
// each repository and one for the folder layout, with the kinds counted, the
// findings' count and a chevron. A press opens the group's findings under it;
// a group that loads is a loading row. Props only.
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ListRow,
  Skeleton,
  SkeletonGroup,
  Stack,
} from '@eshelton328/component-library-1701'
import { useState } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ContextDriftGroup } from '../types.ts'

const count = css({ display: 'inline-flex', alignItems: 'center', gap: '8', textStyle: 'monoSm', color: 'fg.muted' })

/** `ncc check`'s text with no backticks (NCC-189): `ListRow`'s title and meta are plain text. */
const plain = (text: string) => text.replace(/`([^`]*)`/g, '$1')

const findingsWord = (n: number) => `${String(n)} finding${n === 1 ? '' : 's'}`

export type DriftGroupRowsProps = { groups: readonly ContextDriftGroup[]; layout: Viewport }

export function DriftGroupRows({ groups, layout }: DriftGroupRowsProps) {
  const [open, setOpen] = useState<readonly string[]>([])
  const padding = layout === 'phone' ? 'phoneSides' : undefined
  // The frames draw compact rows on the desktop (D01) and default ones, 64 apart, on a tablet or phone (T01, M01).
  const density = layout === 'desktop' ? 'compact' : undefined
  return (
    <Stack gap="0">
      {groups.map((g) => {
        if (g.loading === true)
          return (
            <SkeletonGroup key={g.key} label={`Reading ${g.title}`}>
              <ListRow loading density={density} padding={padding} title={g.title} meta={<Skeleton width="word" />} />
            </SkeletonGroup>
          )
        const isOpen = open.includes(g.key)
        const toggle = () => {
          setOpen((o) => (isOpen ? o.filter((k) => k !== g.key) : [...o, g.key]))
        }
        return (
          <div key={g.key} data-figma={`drift group · ${g.title}`}>
            <ListRow
              density={density}
              padding={padding}
              title={g.title}
              meta={plain(g.meta)}
              trailingAlign="center"
              trailing={
                g.count === 0 ? undefined : (
                  <span className={count}>
                    {findingsWord(g.count)}
                    {isOpen ? <ChevronDownIcon /> : <ChevronRightIcon />}
                  </span>
                )
              }
              onSelect={g.findings.length === 0 ? undefined : toggle}
              expanded={g.findings.length === 0 ? undefined : isOpen}
            />
            {isOpen
              ? g.findings.map((f) => (
                  <ListRow key={f} level={1} density={density} padding={padding} title={plain(f)} />
                ))
              : null}
          </div>
        )
      })}
    </Stack>
  )
}
