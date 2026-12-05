// A shell pane opened on the phone or tablet: a compact one-row terminal header
// (Back chevron, shell kind mark, title over its workspace, status pill and ⋯
// actions) over the full-height live ANSI terminal (`ShellPane`). The header is
// passed straight into `ShellPane`'s `ScrollFrame` so the frame sits directly
// inside `AppShell` detail and docks the terminal input bar above the iOS
// keyboard (R20). Props only.
import { Button, ChevronLeftIcon, MoreIcon } from '@eshelton328/component-library-1701'
import type { ReactElement, ReactNode } from 'react'
import { css } from '../../../../styled-system/css/index.js'
import type { TerminalSource } from '../liveTerminal.ts'
import type { SidebarLayers, WorkbenchPane } from '../types.ts'
import { ChatHead } from './ChatHead.tsx'
import { ShellPane } from './ShellPane.tsx'

const moreButton = css({ color: 'fg.default', me: '-2' })
const icon = css({ display: 'flex' })
const backButton = css({ mx: '-2' })
const noticeSlot = css({ display: 'flex', px: '12', pt: '8' })

export type PhoneShellProps = {
  pane: Extract<WorkbenchPane, { type: 'shell' }>
  workspace: string
  backLabel: string
  onBack?: (() => void) | undefined
  /** The shell's actions menu/sheet, given the ⋯ trigger; the bare ⋯ when not set. */
  renderMenu?: ((trigger: ReactElement) => ReactNode) | undefined
  noActions?: boolean | undefined
  /** Drawn in the header in place of the title while the owner renames the shell pane. */
  rename?: ReactNode
  device?: 'phone' | 'tablet' | undefined
  layers?: SidebarLayers | undefined
  terminal?: TerminalSource | undefined
  notice?: ReactNode
}

export function PhoneShell({
  pane,
  workspace,
  backLabel,
  onBack,
  renderMenu,
  noActions,
  rename,
  device = 'phone',
  layers,
  terminal,
  notice,
}: PhoneShellProps) {
  const more = (
    <Button variant="text" size="xs" iconOnly touch className={moreButton} aria-label={`${pane.head.title} actions`}>
      <span className={icon} data-figma={layers?.chatActions}>
        <MoreIcon size="20" />
      </span>
    </Button>
  )
  const head = (
    <ChatHead
      key={`head:${pane.id}`}
      size={device === 'tablet' ? 'full' : 'phone'}
      head={pane.head}
      workspace={workspace}
      contextLabel=""
      // Compact one-row header for shell panes: shows workspace + shell label under the title with no model chip row.
      meta={workspace === '' ? pane.head.model : `${workspace} · ${pane.head.model}`}
      back={
        <Button
          variant="text"
          size="xs"
          iconOnly
          keepIconSize
          touch
          className={backButton}
          aria-label={backLabel}
          onClick={onBack}
          data-figma={layers?.phoneBack}
        >
          <ChevronLeftIcon size="20" />
        </Button>
      }
      menu={noActions === true ? null : renderMenu === undefined ? more : renderMenu(more)}
      rename={rename}
      figma={{ head: layers?.chatHead, actions: layers?.chatActions }}
    />
  )
  return (
    <ShellPane
      key={pane.id}
      paneId={pane.id}
      label={pane.head.title}
      lines={pane.lines}
      prompt={pane.prompt}
      notLive={pane.notLive}
      terminal={terminal}
      figma={layers?.shell}
      header={
        notice === undefined ? (
          head
        ) : (
          <>
            <div className={noticeSlot}>{notice}</div>
            {head}
          </>
        )
      }
    />
  )
}
