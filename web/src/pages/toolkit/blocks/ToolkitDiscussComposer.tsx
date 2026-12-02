// The discussion's reply box (D5 `composer` 438:50, T5 and M7
// `composer · discussion`): the library Composer with the attach button and,
// on the desktop, the model chip. A suggestion of the empty state puts its
// question here. Attach opens nothing: no file flow is designed (deviations).
// Props only.
import { Composer, ModelChip } from '@eshelton328/component-library-1701'
import { useDictation } from '../../../lib/dictation.ts'
import type { ToolkitDiscussion } from '../types.ts'

export type ToolkitDiscussComposerProps = {
  discussion: Pick<ToolkitDiscussion, 'placeholder' | 'model'>
  /** The Figma layer: `composer` in the desktop panel (D5), `composer · discussion` on a page (T5, M7). */
  layer: string
  /** The model chip after the attach button, as the desktop panel draws it (D5 `model` 438:56). */
  model?: boolean | undefined
  /** What the owner has typed. */
  draft: string
  onDraftChange: (text: string) => void
  onSend: (text: string) => void
}

/** Attach waits for a file flow: a press does nothing yet. */
const attachWaits = () => undefined

export function ToolkitDiscussComposer({
  discussion,
  layer,
  model = false,
  draft,
  onDraftChange,
  onSend,
}: ToolkitDiscussComposerProps) {
  const voice = useDictation({
    getText: () => draft,
    onTextChange: onDraftChange,
  })
  return (
    <div data-figma={layer} data-keyboard-keep="">
      <Composer
        label={discussion.placeholder}
        placeholder={discussion.placeholder}
        value={draft}
        onValueChange={onDraftChange}
        onSend={(text) => {
          if (voice.state === 'idle') {
            onSend(text)
            return true
          }
          return voice.flushBeforeSend().then((flushed) => {
            const finalText = flushed ?? text
            if (finalText.trim() === '') return false
            onSend(finalText)
            return true
          })
        }}
        onAttach={attachWaits}
        {...(voice.available
          ? {
              voiceState: voice.state,
              onVoiceStart: voice.start,
              onVoiceStop: voice.stop,
            }
          : {})}
        model={
          model ? (
            <span data-figma="model">
              <ModelChip model={discussion.model} options={[{ value: discussion.model, label: discussion.model }]} />
            </span>
          ) : undefined
        }
      />
    </div>
  )
}
