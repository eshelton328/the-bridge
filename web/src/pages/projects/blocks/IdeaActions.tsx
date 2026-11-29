// The action card of an idea's page (d-135, D09): Chat about this idea
// across the card (NCC-132 AC2: off while busy, with a status line for a
// start or send that missed), then Make a feature and Park, which the
// frames draw and the app cannot run yet: both are off, and a line under
// them names their issues (NCC-199, NCC-200). Props only.
import { Button, ChatIcon, ClockIcon, FeatureIcon, Panel } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectPageWords, QuickChatStatus } from '../types.ts'

// The frames inset the buttons 24 from the card's sides on the desktop and the tablet and 20 on the phone, 16 from
// its top and 20 from its bottom: the panel's own 16 and 12, plus this. A column stretches the chat button across the card.
const cardStyle = css.raw({ display: 'flex', flexDirection: 'column', gap: '8', pt: '4', pb: '8' })
const card = {
  desktop: css(cardStyle, { px: '8' }),
  tablet: css(cardStyle, { px: '8' }),
  phone: css(cardStyle, { px: '4' }),
} as const satisfies Record<Viewport, string>
const chatRow = css({ display: 'flex', flexDirection: 'column' })
// About 10 under the chat button, with the panel's gap of 8.
const later = css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12', pt: '2' })
// Why Make a feature and Park are off.
const reason = css({ textStyle: 'small', color: 'fg.muted' })
// An empty status line keeps its place for a screen reader and takes no height.
const line = css({ textStyle: 'small', color: 'fg.muted', _empty: { display: 'contents' } })

export type IdeaActionsProps = {
  words: Pick<ProjectPageWords, 'ideaChat'> & {
    ideaPage: Pick<ProjectPageWords['ideaPage'], 'makeFeature' | 'park'> & {
      notBuilt: Pick<ProjectPageWords['ideaPage']['notBuilt'], 'actions'>
    }
  }
  /** The chat start's status: busy, or the line of a miss. */
  chat?: QuickChatStatus | undefined
  /** The buttons are 32 high on the desktop and 36 on a touch screen, as the frames draw them. */
  layout?: Viewport | undefined
  onChat?: (() => void) | undefined
}

export function IdeaActions({ words, chat, layout = 'desktop', onChat }: IdeaActionsProps) {
  const size = layout === 'desktop' ? 'md' : 'lg'
  return (
    <Panel>
      <div className={card[layout]}>
        <div className={chatRow}>
          <Button variant="primary" size={size} disabled={chat?.busy === true} onClick={onChat}>
            <ChatIcon />
            {words.ideaChat}
          </Button>
        </div>
        <div className={later}>
          <Button variant="secondary" size={size} disabled>
            <FeatureIcon />
            {words.ideaPage.makeFeature}
          </Button>
          <Button variant="text" size={size} disabled>
            <ClockIcon />
            {words.ideaPage.park}
          </Button>
        </div>
        <p className={reason}>{words.ideaPage.notBuilt.actions}</p>
        <p role="status" className={line}>
          {chat?.line ?? ''}
        </p>
      </div>
    </Panel>
  )
}
