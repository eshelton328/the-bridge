// An idea's page on a project's page (R11, NCC-132's live slice; d-135,
// D09, T09b, T09, M09): its head (IdeaHeader), then the record's text as
// Markdown in a Panel (links underlined, list markers), less its first `# `
// heading, the action card (IdeaActions), the Open questions panel (the
// loader takes the list out of the text, ../ideaBody.ts) and the Links
// panel. On the desktop and on an iPad in landscape the text is the wide
// column and the others stack beside it (D09, T09b); on an iPad in
// portrait and on the phone one column starts with the action card (T09,
// M09). Props only.
import { MarkdownView, Panel } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import { MarkdownText } from '../../../blocks/MarkdownText.tsx'
import type { Viewport } from '../../../lib/screenState.ts'
import type { IdeaPage, ProjectPageWords, QuickChatStatus } from '../types.ts'
import { IdeaActions } from './IdeaActions.tsx'
import { IdeaHeader } from './IdeaHeader.tsx'
import { IdeaLinks } from './IdeaLinks.tsx'
import { IdeaQuestions } from './IdeaQuestions.tsx'

// One column (T09, M09): the action card, the text, the questions and the links. Two columns (D09, T09b): the text
// beside the others, about 8 to their 5, as D09 (834 and 520) and T09b (645 and 402) draw them; the last row is
// flexible, so the text's height goes there and the side's rows keep theirs.
const oneColumn = css.raw({
  display: 'grid',
  gap: '20',
  alignItems: 'start',
  gridTemplateColumns: '[minmax(0, 1fr)]',
  gridTemplateAreas: '["actions" "text" "questions" "links"]',
})
const twoColumns = css.raw({
  gridTemplateColumns: '[minmax(0, 8fr) minmax(0, 5fr)]',
  gridTemplateRows: '[auto auto auto 1fr]',
  gridTemplateAreas: '["text actions" "text questions" "text links" "text ."]',
})
const body = {
  desktop: css(oneColumn, twoColumns, { pt: '24' }),
  tablet: css(oneColumn, { pt: '24', _landscape: twoColumns }),
  // The phone's panels are about 18 apart (M09), the others' about 20.
  phone: css(oneColumn, { pt: '20', gap: '16' }),
} as const satisfies Record<Viewport, string>
// The frames inset the text about 26 from the panel's sides on the desktop and the tablet and 20 on the phone, with
// about 26 over its first line and 32 under its last: the panel's own 16 and 12, plus this.
const textInset = {
  desktop: css({ px: '8', pt: '4', pb: '8' }),
  tablet: css({ px: '8', pt: '4', pb: '8' }),
  phone: css({ px: '4', pt: '4', pb: '8' }),
} as const satisfies Record<Viewport, string>
const area = {
  text: css({ gridArea: 'text' }),
  actions: css({ gridArea: 'actions' }),
  questions: css({ gridArea: 'questions' }),
  links: css({ gridArea: 'links' }),
}

/** The record's text without its first `# ` heading (an empty one too), which the page draws as its title; never the next line. */
const bodyOf = (text: string) => text.replace(/^\s*#(?:[ \t][^\n]*)?(?:\n+|$)/, '')

export type IdeaViewProps = {
  idea: IdeaPage
  words: Pick<ProjectPageWords, 'ideaKinds' | 'ideaStates' | 'ideaBack' | 'ideaBackLabel' | 'ideaChat' | 'ideaPage'>
  layout: Viewport
  /** The chat start's status: busy, or the line of a miss. */
  chat?: QuickChatStatus | undefined
  onBack?: (() => void) | undefined
  onChat?: (() => void) | undefined
  /** Park's status: busy, or the line of a write that missed. */
  park?: QuickChatStatus | undefined
  /** Make a feature's status: busy, or the line of a write that missed (R15, R16). */
  feature?: QuickChatStatus | undefined
  /** Parks the idea, or reopens a Parked one (R17). */
  onPark?: (() => void) | undefined
  /** Promotes the idea to a feature record (R15, R16). */
  onMakeFeature?: (() => void) | undefined
  /** Opens a linked idea's page. */
  onIdeaOpen?: ((id: string) => void) | undefined
}

export function IdeaView({
  idea,
  words,
  layout,
  chat,
  park,
  feature,
  onBack,
  onChat,
  onPark,
  onMakeFeature,
  onIdeaOpen,
}: IdeaViewProps) {
  const hasFeature = (idea.links ?? []).some((l) => l.kind === 'feature')
  return (
    <article>
      <IdeaHeader idea={idea} words={words} layout={layout} onBack={onBack} />
      <div className={body[layout]}>
        <div className={area.text}>
          <Panel>
            <div className={textInset[layout]}>
              <MarkdownView padding="none">
                <MarkdownText text={bodyOf(idea.body)} />
              </MarkdownView>
            </div>
          </Panel>
        </div>
        <div className={area.actions}>
          <IdeaActions
            words={words}
            chat={chat}
            park={park}
            feature={feature}
            hasFeature={hasFeature}
            parked={idea.row.state === 'parked'}
            layout={layout}
            onChat={onChat}
            onMakeFeature={onMakeFeature}
            onPark={onPark}
          />
        </div>
        <div className={area.questions}>
          <IdeaQuestions title={words.ideaPage.questions} questions={idea.questions ?? []} />
        </div>
        <div className={area.links}>
          <IdeaLinks links={idea.links ?? []} words={words.ideaPage} onOpen={onIdeaOpen} />
        </div>
      </div>
    </article>
  )
}
