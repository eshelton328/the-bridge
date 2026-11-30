// The action card of an idea's page (d-135, D09): Chat about this idea
// across the card (NCC-132 AC2: off while busy, with a status line for a
// start or send that missed), then Make a feature, which the frames draw
// and the app cannot run yet (off, with a line that names NCC-199), and
// Park, or Reopen on a Parked idea (R17; off while busy). Props only.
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
// Why Make a feature is off.
const reason = css({ textStyle: 'small', color: 'fg.muted' })
// An empty status line keeps its place for a screen reader and takes no height.
const line = css({ textStyle: 'small', color: 'fg.muted', _empty: { display: 'contents' } })

export type IdeaActionsProps = {
  words: Pick<ProjectPageWords, 'ideaChat'> & {
    ideaPage: Pick<ProjectPageWords['ideaPage'], 'makeFeature' | 'park' | 'reopen'> & {
      notBuilt: Pick<ProjectPageWords['ideaPage']['notBuilt'], 'actions'>
    }
  }
  /** The chat start's status: busy, or the line of a miss. */
  chat?: QuickChatStatus | undefined
  /** Park's status: busy, or the line of a write that missed. */
  park?: QuickChatStatus | undefined
  /** Make a feature's status: busy, or the line of a write that missed (R15, R16). */
  feature?: QuickChatStatus | undefined
  /** True when the idea already links a feature record (R16). */
  hasFeature?: boolean | undefined
  /** True on a Parked idea: the button reads Reopen. */
  parked?: boolean | undefined
  /** The buttons are 32 high on the desktop and 36 on a touch screen, as the frames draw them. */
  layout?: Viewport | undefined
  onChat?: (() => void) | undefined
  onMakeFeature?: (() => void) | undefined
  onPark?: (() => void) | undefined
}

export function IdeaActions({
  words,
  chat,
  park,
  feature,
  hasFeature = false,
  parked = false,
  layout = 'desktop',
  onChat,
  onMakeFeature,
  onPark,
}: IdeaActionsProps) {
  const size = layout === 'desktop' ? 'md' : 'lg'
  const featureDisabled = feature?.busy === true || hasFeature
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
          <Button variant="secondary" size={size} disabled={featureDisabled} onClick={onMakeFeature}>
            <FeatureIcon />
            {words.ideaPage.makeFeature}
          </Button>
          <Button variant="text" size={size} disabled={park?.busy === true} onClick={onPark}>
            <ClockIcon />
            {parked ? words.ideaPage.reopen : words.ideaPage.park}
          </Button>
        </div>
        {hasFeature ? <p className={reason}>Already linked to a feature</p> : null}
        <p role="status" className={line}>
          {feature?.line ?? park?.line ?? chat?.line ?? ''}
        </p>
      </div>
    </Panel>
  )
}
