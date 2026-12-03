// Quick chat's composer (R8): the library `Dialog` on every size, as no frame draws it. On a false `onSend` the
// composer keeps the text and shows the page's line. Props only.
import { useState } from 'react'
import { Button, Composer, Dialog } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import { useDictation } from '../../../lib/dictation.ts'
import type { ProjectPageWords, QuickChatStatus } from '../types.ts'

const lineRow = css({ display: 'flex', alignItems: 'center', gap: '8', textStyle: 'small', color: 'fg.muted' })

export type QuickChatProps = {
  words: ProjectPageWords
  status: QuickChatStatus
  onSend: (text: string) => Promise<boolean>
  onRetry?: (() => void) | undefined
  onClose: () => void
}

export function QuickChat({ words, status, onSend, onRetry, onClose }: QuickChatProps) {
  const [draft, setDraft] = useState('')
  const voice = useDictation({
    getText: () => draft,
    onTextChange: setDraft,
    disabled: status.busy,
    hotkey: true,
  })
  const send = async (text: string): Promise<boolean> => {
    const finalText = voice.state === 'idle' ? text : ((await voice.flushBeforeSend()) ?? text)
    if (finalText.trim() === '') return false
    const ok = await onSend(finalText)
    if (ok) setDraft('')
    return ok
  }
  const line = status.line ?? voice.line
  return (
    <Dialog
      size="lg"
      title={words.quickChat}
      closeButton
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Composer
        label={words.message}
        placeholder={words.message}
        value={draft}
        onValueChange={setDraft}
        onSend={send}
        sendDisabled={status.busy}
        {...(voice.available
          ? {
              voiceState: voice.state,
              onVoiceStart: voice.start,
              onVoiceStop: voice.stop,
            }
          : {})}
      />
      {line === undefined ? null : (
        <div className={lineRow}>
          <p role="status">{line}</p>
          {status.line !== undefined && status.retry === true ? (
            <Button size="sm" onClick={onRetry} disabled={status.busy}>
              {words.retry}
            </Button>
          ) : null}
        </div>
      )}
    </Dialog>
  )
}
