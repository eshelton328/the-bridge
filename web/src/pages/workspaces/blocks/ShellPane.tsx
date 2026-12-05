// A shell pane's body: for fixtures, the terminal's lines in mono drawn by the
// library's `TerminalLines` (D1 105:337) or `NotLive`. For live Herdr shells
// (`terminal`), renders real ANSI-colored terminal scrollback in a recessed
// mono terminal well with a block cursor, auto-pinned bottom scroll, quick
// terminal keys (Tab, Esc, Ctrl+C, Ctrl+D, arrows, Clear), and a terminal
// command input line docked at the bottom of the ScrollFrame. Props only.
import type { TerminalKey } from '@bridge/contract'
import { Button, ScrollFrame, TerminalLines } from '@eshelton328/component-library-1701'
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { css } from '../../../../styled-system/css/index.js'
import { BlockBoundary } from '../../../errors/BlockBoundary.tsx'
import type { TerminalSource } from '../liveTerminal.ts'
import type { ShellLine } from '../types.ts'
import { parseAnsiLines } from './ansiTerminal.ts'
import { NewestButton } from './NewestButton.tsx'
import { NotLive } from './NotLive.tsx'
import { TranscriptProblem } from './TranscriptProblem.tsx'
import { usePinnedEnd } from './usePinnedEnd.ts'

// The pane's body is a flex column; the terminal fills it.
const fill = css({ display: 'flex', flexDirection: 'column', flex: '1', minH: '[0]' })
const terminalBody = css({ bg: 'surface.well', p: '0' })
const terminalScreen = css({
  display: 'flex',
  flexDirection: 'column',
  flex: '1',
  minH: '[100%]',
  p: '12',
  textStyle: 'mono',
  color: 'fg.default',
  userSelect: 'text',
})
const terminalLine = css({
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  _empty: { _before: { content: '"\\200b"' } },
})
const blockCursor = css({
  display: 'inline-block',
  w: 'icon.8',
  h: 'icon.16',
  ml: '2',
  bg: 'fg.default',
  verticalAlign: 'text-bottom',
})
const connectingLine = css({ textStyle: 'monoSm', color: 'fg.muted' })
const problemSlot = css({ px: '12', pb: '12' })

const terminalFooter = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '6',
  px: '10',
  py: '8',
  bg: 'surface.chrome',
  borderTopWidth: 'default',
  borderTopStyle: 'solid',
  borderTopColor: 'border.default',
})
const keyStrip = css({
  display: 'flex',
  alignItems: 'center',
  gap: '6',
  overflowX: 'auto',
})
const keyButton = css({
  flexShrink: '0',
  fontFamily: 'mono',
})
const commandForm = css({
  display: 'flex',
  alignItems: 'center',
  gap: '8',
  px: '10',
  py: '4',
  bg: 'surface.well',
  borderWidth: 'default',
  borderStyle: 'solid',
  borderColor: 'border.control',
  borderRadius: 'md',
  _focusWithin: { borderColor: 'border.focus' },
})
const promptGlyph = css({
  textStyle: 'mono',
  color: 'fg.muted',
  userSelect: 'none',
  flexShrink: '0',
})
const commandInput = css({
  flex: '1',
  minW: '[0]',
  bg: 'transparent',
  border: 'none',
  outline: 'none',
  textStyle: 'mono',
  color: 'fg.default',
  py: '4',
  _placeholder: { color: 'fg.subtle' },
})

const quickKeys: readonly { readonly key: TerminalKey; readonly label: string; readonly ariaLabel: string }[] = [
  { key: 'tab', label: 'Tab', ariaLabel: 'Send Tab' },
  { key: 'esc', label: 'Esc', ariaLabel: 'Send Escape' },
  { key: 'ctrl+c', label: 'Ctrl+C', ariaLabel: 'Send Ctrl+C' },
  { key: 'ctrl+d', label: 'Ctrl+D', ariaLabel: 'Send Ctrl+D' },
  { key: 'up', label: '↑', ariaLabel: 'Previous command' },
  { key: 'down', label: '↓', ariaLabel: 'Next command' },
  { key: 'ctrl+l', label: 'Clear', ariaLabel: 'Clear terminal' },
]

export type ShellPaneProps = {
  /** The pane's id; a new id resets the terminal's boundary. */
  paneId: string
  /** Names the terminal for assistive technology, such as the pane's title. */
  label: string
  lines: readonly ShellLine[]
  prompt: string
  /** Live Herdr terminal source; when set, renders ANSI terminal output and command input instead of fixture lines. */
  terminal?: TerminalSource | undefined
  /**
   * Optional header placed directly on the `ScrollFrame` (used by `PhoneShell` so the frame sits directly inside
   * `AppShell` detail and docks the input bar above the iOS keyboard).
   */
  header?: ReactNode
  /** Called before sending input in a live workbench pane, so herdr focuses this pane first. */
  onFocusPane?: (() => void) | undefined
  /** A live shell's text in place of its terminal, such as "Terminal not live yet" (d-117); `lines` when not set. */
  notLive?: string | undefined
  /** The Figma layer of the terminal, for the fidelity checks; D1's when not set. */
  figma?: string | undefined
}

function LiveShellBody({
  paneId,
  label,
  terminal,
  header,
  onFocusPane,
  figma,
}: {
  paneId: string
  label: string
  terminal: TerminalSource
  header?: ReactNode
  onFocusPane?: (() => void) | undefined
  figma: string
}) {
  const view = useSyncExternalStore(terminal.subscribe, terminal.view)
  useEffect(() => terminal.watch(), [terminal])
  const parsed = useMemo(() => parseAnsiLines(view.text), [view.text])
  const pin = usePinnedEnd(true, paneId, view.revision)
  const [command, setCommand] = useState('')
  const [sending, setSending] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const sendKeys = (keys: TerminalKey[]) => {
    if (sending) return
    onFocusPane?.()
    setSending(true)
    void terminal.sendInput({ keys }).finally(() => {
      setSending(false)
    })
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (sending) return
    onFocusPane?.()
    const payload = command.length > 0 ? { text: command, keys: ['enter' as const] } : { keys: ['enter' as const] }
    setSending(true)
    void terminal.sendInput(payload).then((ok) => {
      setSending(false)
      if (ok) setCommand('')
    })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Tab') {
      event.preventDefault()
      sendKeys(['tab'])
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      sendKeys(['esc'])
      return
    }
    if (event.key === 'ArrowUp' && command === '') {
      event.preventDefault()
      sendKeys(['up'])
      return
    }
    if (event.key === 'ArrowDown' && command === '') {
      event.preventDefault()
      sendKeys(['down'])
      return
    }
    if (event.ctrlKey && !event.metaKey && !event.altKey) {
      const lower = event.key.toLowerCase()
      if (lower === 'c' && command === '') {
        event.preventDefault()
        sendKeys(['ctrl+c'])
      } else if (lower === 'd' && command === '') {
        event.preventDefault()
        sendKeys(['ctrl+d'])
      } else if (lower === 'l') {
        event.preventDefault()
        sendKeys(['ctrl+l'])
      }
    }
  }

  const footer = (
    <div ref={pin.ref} className={terminalFooter} data-pane-floor>
      <div className={keyStrip} role="toolbar" aria-label="Terminal keys">
        {quickKeys.map((item) => (
          <Button
            key={item.key}
            size="xs"
            className={keyButton}
            aria-label={item.ariaLabel}
            disabled={sending}
            onMouseDown={(event) => {
              // Keep focus on the command input so the mobile keyboard stays open while tapping terminal keys.
              event.preventDefault()
            }}
            onClick={() => {
              sendKeys([item.key])
            }}
          >
            {item.label}
          </Button>
        ))}
      </div>
      <form className={commandForm} onSubmit={submit}>
        <span className={promptGlyph} aria-hidden="true">
          $
        </span>
        <input
          ref={inputRef}
          type="text"
          className={commandInput}
          value={command}
          onChange={(event) => {
            setCommand(event.target.value)
          }}
          onKeyDown={onKeyDown}
          aria-label={`Command for ${label}`}
          placeholder="Type command…"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="send"
        />
        <Button type="submit" variant="primary" size="xs" disabled={sending} aria-label="Run command">
          ↵
        </Button>
      </form>
    </div>
  )

  const content = (
    <BlockBoundary contentKey={paneId}>
      <div className={terminalScreen} role="log" aria-label={label}>
        {!view.loaded && view.problem === undefined ? (
          <span className={connectingLine}>Connecting to shell…</span>
        ) : (
          parsed.map((line, lineIndex) => {
            const isLast = lineIndex === parsed.length - 1
            return (
              <div key={lineIndex} className={terminalLine}>
                {line.map((span, spanIndex) => (
                  <span
                    key={spanIndex}
                    style={{
                      ...(span.fg === undefined ? {} : { color: span.fg }),
                      ...(span.bg === undefined ? {} : { backgroundColor: span.bg }),
                      ...(span.bold ? { fontWeight: 700 } : {}),
                      ...(span.dim ? { opacity: 0.65 } : {}),
                      ...(span.italic ? { fontStyle: 'italic' } : {}),
                      ...(span.underline ? { textDecoration: 'underline' } : {}),
                    }}
                  >
                    {span.text}
                  </span>
                ))}
                {isLast ? <span className={blockCursor} aria-hidden="true" /> : null}
              </div>
            )
          })
        )}
      </div>
      {view.problem === undefined ? null : (
        <div className={problemSlot}>
          <TranscriptProblem text={view.problem} onRetry={terminal.retry} />
        </div>
      )}
      <NewestButton newest={pin.newest} />
    </BlockBoundary>
  )

  if (header !== undefined) {
    return (
      <ScrollFrame header={header} footer={footer} bodyClassName={terminalBody}>
        {content}
      </ScrollFrame>
    )
  }

  return (
    <div className={fill} data-figma={figma}>
      <ScrollFrame footer={footer} bodyClassName={terminalBody}>
        {content}
      </ScrollFrame>
    </div>
  )
}

export function ShellPane({
  paneId,
  label,
  lines,
  prompt,
  terminal,
  header,
  onFocusPane,
  notLive,
  figma = '105:337',
}: ShellPaneProps) {
  if (terminal !== undefined) {
    return (
      <LiveShellBody
        paneId={paneId}
        label={label}
        terminal={terminal}
        header={header}
        onFocusPane={onFocusPane}
        figma={figma}
      />
    )
  }
  const fixtureBody =
    notLive === undefined ? (
      <BlockBoundary contentKey={paneId}>
        <TerminalLines label={label} lines={lines} prompt={prompt} />
      </BlockBoundary>
    ) : (
      <NotLive text={notLive} />
    )
  if (header !== undefined) {
    return <ScrollFrame header={header}>{fixtureBody}</ScrollFrame>
  }
  return (
    <div className={fill} data-figma={figma}>
      <ScrollFrame>{fixtureBody}</ScrollFrame>
    </div>
  )
}
